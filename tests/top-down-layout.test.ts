import * as assert from "node:assert/strict";
import { test } from "node:test";
import { TASK_SIZE } from "../src/Constants";
import {
	NodePositionsCalculator,
	NoTaskId,
	ParentToChildHorizontalGap,
	ParentToChildVerticalGap,
	RootTaskId,
	TopDownSiblingGap,
} from "../src/NodePositionsCalculator";
import { ElbowRadius, parentChildCurvePath } from "../src/parentChildCurve";
import { blockerPath, connectionAnchor } from "../src/connectionGeometry";
import { placeInLine } from "../src/dragOrder";
import { ProjectData } from "../src/data/ProjectData.svelte";
import {
	parseProjectFileJson,
	TASKMAP_FILE_SCHEMA_VERSION,
} from "../src/data/ProjectDataSchema";
import {
	isLayoutChoice,
	LayoutChoice,
	StatusCode,
	type TaskData,
	type TaskId,
	type Vector2,
} from "../src/types";
import { layoutRootPosition, layoutSizes, layoutTasks } from "./layoutFixture";

if (!("$state" in globalThis)) {
	Object.defineProperty(globalThis, "$state", {
		value: <T>(value: T) => value,
	});
}

function calculate(compact = false, focusedTaskId: TaskId = RootTaskId) {
	const calculator = new NodePositionsCalculator();
	calculator.Layout = LayoutChoice.TopDown;
	calculator.Compact = compact;
	calculator.FocusedTaskId = focusedTaskId;
	return calculator.CalculatePositionsInGlobalFrame(
		layoutTasks,
		layoutRootPosition,
		layoutSizes,
	);
}

const sizeOf = (id: TaskId) =>
	layoutSizes.get(id) ?? { x: TASK_SIZE.width, y: TASK_SIZE.height };
const byId = new Map(layoutTasks.map((t) => [t.taskId, t]));
const childrenOf = (id: TaskId) =>
	layoutTasks
		.filter((t) => t.parentId === id)
		.sort((a, b) => a.priority - b.priority)
		.map((t) => t.taskId);

function assertNoOverlaps(positions: Map<TaskId, Vector2>) {
	for (const a of layoutTasks) {
		for (const b of layoutTasks) {
			if (a.taskId >= b.taskId) continue;
			const pa = positions.get(a.taskId)!;
			const pb = positions.get(b.taskId)!;
			const sa = sizeOf(a.taskId);
			const sb = sizeOf(b.taskId);
			const overlap =
				pa.x < pb.x + sb.x &&
				pb.x < pa.x + sa.x &&
				pa.y < pb.y + sb.y &&
				pb.y < pa.y + sa.y;
			assert.ok(!overlap, `tasks ${a.taskId} and ${b.taskId} overlap`);
		}
	}
}

/** Top of each depth's row, from the tallest task at each depth. */
function rowTops(): number[] {
	const heights: number[] = [];
	for (const t of layoutTasks) {
		heights[t.depth] = Math.max(heights[t.depth] ?? 0, sizeOf(t.taskId).y);
	}
	const tops = [layoutRootPosition.y];
	for (let d = 1; d < heights.length; d++) {
		tops.push(tops[d - 1] + heights[d - 1] + ParentToChildVerticalGap);
	}
	return tops;
}

for (const compact of [false, true]) {
	const label = compact ? "compact" : "spacious";

	void test(`top-down (${label}): the root stays in place and no tasks overlap`, () => {
		const positions = calculate(compact);
		assert.deepEqual(positions.get(RootTaskId), layoutRootPosition);
		assertNoOverlaps(positions);
	});

	void test(`top-down (${label}): each depth is one row, a vertical gap below the row above`, () => {
		const positions = calculate(compact);
		const tops = rowTops();
		for (const t of layoutTasks) {
			assert.equal(
				positions.get(t.taskId)!.y,
				tops[t.depth],
				`task ${t.taskId}`,
			);
		}
		// The first row of children starts one card and one gap below the root.
		assert.equal(
			tops[1],
			layoutRootPosition.y + TASK_SIZE.height + ParentToChildVerticalGap,
		);
	});

	void test(`top-down (${label}): siblings run left to right in priority order`, () => {
		const positions = calculate(compact);
		for (const t of layoutTasks) {
			const kids = childrenOf(t.taskId);
			for (let i = 1; i < kids.length; i++) {
				const left = positions.get(kids[i - 1])!;
				const right = positions.get(kids[i])!;
				assert.ok(
					right.x >= left.x + TASK_SIZE.width + TopDownSiblingGap,
					`${kids[i - 1]} should sit left of ${kids[i]}`,
				);
			}
		}
	});

	void test(`top-down (${label}): a parent is centred over its row of children`, () => {
		const positions = calculate(compact);
		const centre = (id: TaskId) => positions.get(id)!.x + sizeOf(id).x / 2;
		// E (10) has three leaf children.
		const kids = childrenOf(10);
		const left = positions.get(kids[0])!.x;
		const right = positions.get(kids[kids.length - 1])!.x + TASK_SIZE.width;
		assert.equal(centre(10), (left + right) / 2);
	});
}

void test("top-down: compact packs the map narrower than spacious", () => {
	const width = (positions: Map<TaskId, Vector2>) => {
		const xs = layoutTasks.map((t) => positions.get(t.taskId)!.x);
		return Math.max(...xs) + TASK_SIZE.width - Math.min(...xs);
	};
	assert.ok(width(calculate(true)) < width(calculate(false)));
});

void test("top-down: spacious keeps each root child's branch in its own column", () => {
	const positions = calculate(false);
	const branchOf = (id: TaskId): TaskId => {
		let t = byId.get(id)!;
		while (t.parentId !== RootTaskId) t = byId.get(t.parentId)!;
		return t.taskId;
	};
	const boxes = new Map<TaskId, { left: number; right: number }>();
	for (const t of layoutTasks) {
		if (t.taskId === RootTaskId) continue;
		const b = branchOf(t.taskId);
		const x = positions.get(t.taskId)!.x;
		const box = boxes.get(b) ?? { left: Infinity, right: -Infinity };
		boxes.set(b, {
			left: Math.min(box.left, x),
			right: Math.max(box.right, x + TASK_SIZE.width),
		});
	}
	const roots = childrenOf(RootTaskId);
	for (let i = 1; i < roots.length; i++) {
		assert.ok(
			boxes.get(roots[i - 1])!.right + TopDownSiblingGap <=
				boxes.get(roots[i])!.left,
		);
	}
});

void test("top-down: focus lines the task up under the root", () => {
	const positions = calculate(false, 7);
	for (const id of [1, 4, 7]) {
		assert.equal(positions.get(id)!.x, layoutRootPosition.x, `task ${id}`);
	}
});

void test("tree positions are unchanged by the top-down gaps", () => {
	const calculator = new NodePositionsCalculator();
	const positions = calculator.CalculatePositionsInGlobalFrame(
		layoutTasks,
		layoutRootPosition,
		layoutSizes,
	);
	assert.deepEqual(positions.get(1), { x: 400, y: 30 });
	assert.deepEqual(positions.get(NoTaskId), layoutRootPosition);
	assert.equal(
		positions.get(1)!.x,
		TASK_SIZE.width + ParentToChildHorizontalGap,
	);
});

void test("top-down link: right angles through a rail half a row gap below the parent", () => {
	const start = { x: 140, y: 80 };
	const end = { x: 400, y: 80 + ParentToChildVerticalGap };
	const rail = start.y + ParentToChildVerticalGap / 2;
	const r = ElbowRadius;
	assert.equal(
		parentChildCurvePath(start, end, true),
		`M 140 80 L 140 ${rail - r} Q 140 ${rail} ${140 + r} ${rail} L ${400 - r} ${rail} Q 400 ${rail} 400 ${rail + r} L 400 ${end.y}`,
	);
});

void test("top-down link: a child to the left turns the other way", () => {
	const path = parentChildCurvePath(
		{ x: 400, y: 80 },
		{ x: 100, y: 160 },
		true,
	);
	assert.equal(
		path,
		"M 400 80 L 400 112 Q 400 120 392 120 L 108 120 Q 100 120 100 128 L 100 160",
	);
});

void test("top-down link: siblings of one parent share the rail however deep they sit", () => {
	const start = { x: 500, y: 80 };
	const railOf = (end: { x: number; y: number }) =>
		parentChildCurvePath(start, end, true).split(" ")[6];
	assert.equal(railOf({ x: 200, y: 160 }), railOf({ x: 800, y: 300 }));
});

void test("top-down link: a child within 1px of straight below gets a straight line", () => {
	assert.equal(
		parentChildCurvePath({ x: 140, y: 80 }, { x: 140.5, y: 160 }, true),
		"M 140 80 L 140 160",
	);
});

void test("top-down link: a small sideways step shrinks the corners so they never overlap", () => {
	assert.equal(
		parentChildCurvePath({ x: 100, y: 0 }, { x: 106, y: 80 }, true),
		"M 100 0 L 100 37 Q 100 40 103 40 L 103 40 Q 106 40 106 43 L 106 80",
	);
});

void test("tree and double row keep the S-curve", () => {
	assert.match(
		parentChildCurvePath({ x: 280, y: 40 }, { x: 400, y: 80 }),
		/^M 280 40 C /,
	);
});

void test("anchors: top down uses bottom and top centres, tree uses right and left middles", () => {
	const pos = { x: 10, y: 20 };
	const size = { x: 280, y: 80 };
	assert.deepEqual(connectionAnchor(pos, size, true, true), {
		x: 150,
		y: 100,
	});
	assert.deepEqual(connectionAnchor(pos, size, false, true), {
		x: 150,
		y: 20,
	});
	assert.deepEqual(connectionAnchor(pos, size, true, false), {
		x: 290,
		y: 60,
	});
	assert.deepEqual(connectionAnchor(pos, size, false, false), {
		x: 10,
		y: 60,
	});
});

void test("blocker arrow: the rightward path keeps its previous shape", () => {
	assert.equal(
		blockerPath({ x: 280, y: 40 }, { x: 400, y: 200 }, 340),
		"M 280,40 L 330,40 Q 340,40 340,50 L 340,190 Q 340,200 350,200 L 395,200",
	);
});

void test("blocker arrow: top down turns below the blocker and drops into the blocked task", () => {
	// Blocker's bottom centre to a deeper blocked task's top centre.
	assert.equal(
		blockerPath({ x: 140, y: 80 }, { x: 600, y: 240 }, 120, true),
		"M 140,80 L 140,110 Q 140,120 150,120 L 590,120 Q 600,120 600,130 L 600,235",
	);
});

void test("drag order: top down reads siblings left to right, tree top to bottom", () => {
	const siblings = [
		{ id: 1, position: { x: 0, y: 300 } },
		{ id: 2, position: { x: 500, y: 0 } },
		{ id: 3, position: { x: 250, y: 100 } },
	];
	assert.equal(placeInLine(siblings, 3, true), 1);
	assert.equal(placeInLine(siblings, 2, true), 2);
	assert.equal(placeInLine(siblings, 2, false), 0);
	assert.equal(placeInLine(siblings, 1, false), 2);
});

function task(
	taskId: TaskId,
	parentId: TaskId,
	depth: number,
	priority: number,
): TaskData {
	return {
		taskId,
		parentId,
		depth,
		priority,
		deleted: false,
		hidden: false,
		status: StatusCode.READY,
		name: `task ${taskId}`,
	};
}

void test("top-down: dragging a root child shifts every sibling in between by one", () => {
	const data = new ProjectData({
		schemaVersion: TASKMAP_FILE_SCHEMA_VERSION,
		tasks: [
			task(0, NoTaskId, 0, 0),
			...[1, 2, 3, 4].map((id) => task(id, RootTaskId, 1, id - 1)),
		],
		blockerPairs: [],
		folderPath: undefined,
		curTaskId: 5,
		taskSizeOverrides: [],
		layout: LayoutChoice.TopDown,
	});
	data.setPriority(1, 3);
	assert.deepEqual(
		[1, 2, 3, 4].map((id) => data.getTask(id).priority),
		[3, 0, 1, 2],
	);
	data.recalcPriorities(RootTaskId);
	assert.deepEqual(
		[1, 2, 3, 4].map((id) => data.getTask(id).priority),
		[3, 0, 1, 2],
	);
});

void test("a file saved with the top-down layout loads it, and an unknown layout falls back to tree", () => {
	const file = (layout: string) => ({
		schemaVersion: 3,
		tasks: [task(0, NoTaskId, 0, 0)],
		curTaskId: 1,
		layout,
	});
	assert.ok(isLayoutChoice("top-down"));
	assert.equal(
		new ProjectData(parseProjectFileJson(file("top-down"))).getLayout(),
		LayoutChoice.TopDown,
	);
	assert.equal(
		new ProjectData(parseProjectFileJson(file("spiral"))).getLayout(),
		LayoutChoice.Tree,
	);
});
