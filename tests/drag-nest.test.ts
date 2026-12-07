import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
	insertPriority,
	NEST_STICKINESS,
	nestTarget,
	type NestCandidate,
} from "../src/dragOrder";
import { NoTaskId, RootTaskId } from "../src/NodePositionsCalculator";
import { ChangeParentAction } from "../src/data/Action";
import { ProjectData } from "../src/data/ProjectData.svelte";
import { TASKMAP_FILE_SCHEMA_VERSION } from "../src/data/ProjectDataSchema";
import { StatusCode, type TaskData, type TaskId } from "../src/types";

if (!("$state" in globalThis)) {
	Object.defineProperty(globalThis, "$state", {
		value: <T>(value: T) => value,
	});
}

const CARD = { x: 280, y: 80 };
const at = (x: number, y: number) => ({ position: { x, y }, size: CARD });
const candidate = (
	id: TaskId,
	x: number,
	y: number,
	children: Array<[number, number]> = [],
): NestCandidate => ({
	id,
	...at(x, y),
	children: children.map(([cx, cy]) => at(cx, cy)),
});
const TOP_DOWN_GAP = 80;
const TREE_GAP = 120;

void test("top down: a card dropped fully below another nests under it", () => {
	const a = candidate(1, 0, 0);
	assert.equal(nestTarget(at(0, 100), [a], true, TOP_DOWN_GAP), 1);
});

void test("top down: sliding along the sibling row never nests", () => {
	const a = candidate(1, 0, 0);
	for (const y of [-30, 0, 30, 60]) {
		assert.equal(
			nestTarget(at(150, y), [a], true, TOP_DOWN_GAP),
			undefined,
			`y ${y}`,
		);
	}
});

void test("top down: a card beside the target, or too far below it, does not nest", () => {
	const a = candidate(1, 0, 0);
	assert.equal(nestTarget(at(400, 100), [a], true, TOP_DOWN_GAP), undefined);
	assert.equal(
		nestTarget(at(0, 80 + TOP_DOWN_GAP + 80 + 1), [a], true, TOP_DOWN_GAP),
		undefined,
	);
});

void test("top down: the highlighted target holds on a little past its edge, so it doesn't flicker", () => {
	const a = candidate(1, 0, 0);
	const justAbove = at(0, 80 - NEST_STICKINESS + 2);
	assert.equal(nestTarget(justAbove, [a], true, TOP_DOWN_GAP), undefined);
	assert.equal(nestTarget(justAbove, [a], true, TOP_DOWN_GAP, 1), 1);
});

void test("top down: anywhere across a parent's row of children nests under that parent", () => {
	const a = candidate(1, 0, 0, [
		[-200, 160],
		[400, 160],
	]);
	assert.equal(nestTarget(at(420, 170), [a], true, TOP_DOWN_GAP), 1);
	assert.equal(nestTarget(at(800, 170), [a], true, TOP_DOWN_GAP), undefined);
});

void test("top down: over a child's card nests under the parent; below the child nests under the child", () => {
	const a = candidate(1, 0, 0);
	const child = candidate(2, 0, 160);
	assert.equal(nestTarget(at(10, 170), [a, child], true, TOP_DOWN_GAP), 1);
	assert.equal(nestTarget(at(10, 250), [a, child], true, TOP_DOWN_GAP), 2);
});

void test("tree: a card dropped right of another nests under it; moving up or down reorders", () => {
	const a = candidate(1, 0, 0);
	assert.equal(nestTarget(at(300, 10), [a], false, TREE_GAP), 1);
	assert.equal(nestTarget(at(100, 100), [a], false, TREE_GAP), undefined);
	assert.equal(nestTarget(at(30, -60), [a], false, TREE_GAP), undefined);
});

void test("a dropped card takes the slot its centre points at among the new siblings", () => {
	const siblings = [0, 320, 640].map((x, priority) => ({
		...at(x, 160),
		priority,
	}));
	assert.equal(insertPriority(at(350, 170), siblings, true), 2);
	assert.equal(insertPriority(at(-100, 170), siblings, true), 0);
	assert.equal(insertPriority(at(900, 170), siblings, true), undefined);
	const column = [0, 100, 200].map((y, priority) => ({
		...at(400, y),
		priority,
	}));
	assert.equal(insertPriority(at(400, 120), column, false), 2);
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

void test("nesting inserts at the chosen slot in one undo step", () => {
	const data = new ProjectData({
		schemaVersion: TASKMAP_FILE_SCHEMA_VERSION,
		tasks: [
			task(0, NoTaskId, 0, 0),
			task(1, RootTaskId, 1, 0),
			task(2, RootTaskId, 1, 1),
			task(3, 1, 2, 0),
			task(4, 1, 2, 1),
			task(5, 2, 2, 0),
		],
		blockerPairs: [],
		folderPath: undefined,
		curTaskId: 6,
		taskSizeOverrides: [],
	});
	const action = new ChangeParentAction(2, 1, 1);
	action.do(data);
	assert.deepEqual(
		[3, 2, 4].map((id) => data.getTask(id).priority),
		[0, 1, 2],
	);
	assert.equal(data.getTask(2).depth, 2);
	assert.equal(data.getTask(5).depth, 3);
	action.undo(data);
	assert.equal(data.getTask(2).parentId, RootTaskId);
	assert.deepEqual(
		[1, 2].map((id) => data.getTask(id).priority),
		[0, 1],
	);
	assert.deepEqual(
		[3, 4].map((id) => data.getTask(id).priority),
		[0, 1],
	);
	assert.equal(data.getTask(5).depth, 2);
});
