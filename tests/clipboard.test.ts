import * as assert from "node:assert/strict";
import { test } from "node:test";
import { NoTaskId, RootTaskId } from "../src/NodePositionsCalculator";
import { HistoryManager } from "../src/data/HistoryManager.svelte";
import { ProjectData } from "../src/data/ProjectData.svelte";
import { TASKMAP_FILE_SCHEMA_VERSION } from "../src/data/ProjectDataSchema";
import { VersionedData } from "../src/data/VersionedData";
import {
	countNodes,
	outlineText,
	parseOutline,
	snapshotBranch,
	type ClipNode,
} from "../src/data/taskClipboard";
import { StatusCode, type TaskData, type TaskId } from "../src/types";

if (!("$state" in globalThis)) {
	Object.defineProperty(globalThis, "$state", {
		value: <T>(value: T) => value,
	});
}

function task(
	taskId: TaskId,
	parentId: TaskId,
	depth: number,
	priority: number,
	extra: Partial<TaskData> = {},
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
		...extra,
	};
}

// root(0) > A(1) > [A2(3) prio 1, A1(2) prio 0, gone(4) deleted]; B(5)
function create() {
	const data = new ProjectData({
		schemaVersion: TASKMAP_FILE_SCHEMA_VERSION,
		tasks: [
			task(0, NoTaskId, 0, 0),
			task(1, RootTaskId, 1, 0, { name: "A" }),
			task(2, 1, 2, 0, {
				name: "A1",
				status: StatusCode.DONE,
				path: "Notes/A1.md",
			}),
			task(3, 1, 2, 1, { name: "A2", hidden: true }),
			task(4, 1, 2, 2, { name: "gone", deleted: true }),
			task(5, RootTaskId, 1, 1, { name: "B" }),
		],
		blockerPairs: [],
		folderPath: undefined,
		curTaskId: 6,
		taskSizeOverrides: [],
	});
	return new VersionedData(data, new HistoryManager());
}

const snapshotA = (v: VersionedData) =>
	snapshotBranch(v.getTask, (id) => v.getChildren(id, true), 1);

void test("copying a task keeps its subtasks in order, their status, links and collapsed state, and skips removed ones", () => {
	assert.deepEqual(snapshotA(create()), {
		name: "A",
		status: StatusCode.READY,
		hidden: false,
		children: [
			{
				name: "A1",
				path: "Notes/A1.md",
				status: StatusCode.DONE,
				hidden: false,
				children: [],
			},
			{
				name: "A2",
				status: StatusCode.READY,
				hidden: true,
				children: [],
			},
		],
	});
});

void test("a copy goes to the system clipboard as a tab-indented Markdown list", () => {
	const nodes = [snapshotA(create())];
	assert.equal(outlineText(nodes), "- A\n\t- [x] A1\n\t- A2");
	assert.equal(countNodes(nodes), 3);
});

void test("pasted text becomes tasks: indentation nests, markers and headings go, checkboxes set status", () => {
	const text = [
		"# Shoot",
		"  - [x] Charge batteries",
		"  - [/] Clean lens",
		"    1. Blower first",
		"",
		"  * Pack bag",
		"Edit",
	].join("\n");
	const names = (nodes: ClipNode[]): unknown[] =>
		nodes.map((n) =>
			n.children.length ? [n.name, names(n.children)] : n.name,
		);
	const parsed = parseOutline(text);
	assert.deepEqual(names(parsed), [
		[
			"Shoot",
			["Charge batteries", ["Clean lens", ["Blower first"]], "Pack bag"],
		],
		"Edit",
	]);
	assert.equal(parsed[0].children[0].status, StatusCode.DONE);
	assert.equal(parsed[0].children[1].status, StatusCode.IN_PROGRESS);
	assert.equal(parsed[1].status, StatusCode.READY);
});

void test("an outline copied from a map pastes back with the same shape", () => {
	const nodes = [snapshotA(create())];
	const back = parseOutline(outlineText(nodes));
	assert.deepEqual(
		back.map((n) => [n.name, n.children.map((c) => c.name)]),
		[["A", ["A1", "A2"]]],
	);
	assert.equal(back[0].children[0].status, StatusCode.DONE);
});

void test("pasting adds the branch as the selected task's last subtasks, and undo and redo are one step", () => {
	const v = create();
	const nodes = [snapshotA(v)];
	const firstId = v.pasteBranches(5, nodes);
	assert.equal(firstId, 6);
	const pasted = v.getTask(6);
	assert.deepEqual(
		[pasted.name, pasted.parentId, pasted.depth, pasted.priority],
		["A", 5, 2, 0],
	);
	assert.deepEqual(
		v.getChildren(6).map((id) => [v.getTask(id).name, v.getTask(id).depth]),
		[
			["A1", 3],
			["A2", 3],
		],
	);
	assert.equal(v.getTask(7).path, "Notes/A1.md");

	// A second paste lands after the first.
	v.pasteBranches(5, nodes);
	assert.equal(v.getTask(9).priority, 1);

	v.undo();
	v.undo();
	assert.deepEqual(v.getChildren(5), []);
	assert.equal(v.getTasks().length, 5);
	v.redo();
	assert.deepEqual(v.getChildren(5), [6]);
	assert.equal(v.getTask(6).name, "A");
});
