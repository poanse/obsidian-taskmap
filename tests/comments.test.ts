import * as assert from "node:assert/strict";
import { test } from "node:test";
import { NoTaskId } from "../src/NodePositionsCalculator";
import { ProjectData } from "../src/data/ProjectData.svelte";
import {
	parseProjectFileJson,
	TaskmapDataError,
} from "../src/data/ProjectDataSchema";
import {
	createComment,
	DEFAULT_COMMENT_AUTHOR,
	nextCommentId,
	normaliseComments,
} from "../src/data/comments";
import { StatusCode } from "../src/types";

if (!("$state" in globalThis)) {
	Object.defineProperty(globalThis, "$state", {
		value: <T>(value: T) => value,
	});
}

const baseFile = {
	schemaVersion: 3,
	tasks: [
		{
			name: "root",
			taskId: 0,
			status: StatusCode.READY,
			deleted: false,
			parentId: NoTaskId,
			depth: 0,
			priority: 0,
			hidden: false,
		},
		{
			name: "child",
			taskId: 1,
			status: StatusCode.READY,
			deleted: false,
			parentId: 0,
			depth: 1,
			priority: 0,
			hidden: false,
		},
	],
	blockerPairs: [],
	curTaskId: 2,
};

const load = (file: object) => new ProjectData(parseProjectFileJson(file));

void test("a file saved before comments existed loads with none", () => {
	const data = load(baseFile);
	assert.deepEqual(data.comments, []);
	assert.deepEqual(data.getComments(1), []);
});

void test("a hand-written comment needs only a task and text", () => {
	const data = load({
		...baseFile,
		comments: [{ taskId: 1, text: "Check the lens" }],
	});
	assert.deepEqual(data.getComments(1), [
		{
			id: "c1",
			taskId: 1,
			author: "",
			text: "Check the lens",
			createdAt: "",
			resolved: false,
		},
	]);
});

void test("full comments load as written", () => {
	const comment = {
		id: "agent-7",
		taskId: 1,
		author: "Codex",
		text: "Done",
		createdAt: "2026-12-07T01:00:00.000Z",
		resolved: true,
	};
	assert.deepEqual(load({ ...baseFile, comments: [comment] }).comments, [
		comment,
	]);
});

void test("missing and repeated ids get the lowest free ids; other ids are kept", () => {
	const comments = normaliseComments([
		{ id: "c1", taskId: 1, text: "a" },
		{ id: "c1", taskId: 1, text: "b" },
		{ taskId: 0, text: "c" },
		{ id: "  ", taskId: 0, text: "d" },
		{ id: "mine", taskId: 0, text: "e" },
	]);
	assert.deepEqual(
		comments.map((c) => c.id),
		["c1", "c2", "c3", "c4", "mine"],
	);
});

void test("a comment without text or with a text task id makes the file invalid", () => {
	assert.throws(
		() => load({ ...baseFile, comments: [{ taskId: 1 }] }),
		TaskmapDataError,
	);
	assert.throws(
		() => load({ ...baseFile, comments: [{ taskId: "1", text: "x" }] }),
		TaskmapDataError,
	);
	assert.throws(
		() =>
			load({
				...baseFile,
				comments: [{ taskId: 1, text: "x", resolved: "yes" }],
			}),
		TaskmapDataError,
	);
});

void test("a new comment gets the next id, a time and a fallback author", () => {
	const now = new Date("2026-12-07T02:30:00.000Z");
	const existing = normaliseComments([
		{ taskId: 1, text: "a" },
		{ id: "c3", taskId: 1, text: "b" },
	]);
	assert.equal(nextCommentId(["c1", "c3"]), "c2");
	assert.deepEqual(createComment(existing, 1, "  ", "Hello", now), {
		id: "c2",
		taskId: 1,
		author: DEFAULT_COMMENT_AUTHOR,
		text: "Hello",
		createdAt: now.toISOString(),
		resolved: false,
	});
});

void test("comments can be added, edited, resolved, reopened and deleted, and survive a JSON round trip", () => {
	const data = load(baseFile);
	const first = data.addComment(
		1,
		"Max",
		"Is this the right lens?",
		new Date("2026-12-07T00:00:00.000Z"),
	);
	const second = data.addComment(0, "Codex", "Root note");
	data.editComment(first.id, "Is this the right lens mount?");
	data.setCommentResolved(first.id, true);
	assert.equal(data.getComments(1)[0].resolved, true);
	data.setCommentResolved(first.id, false);
	data.deleteComment(second.id);

	const json = JSON.parse(
		JSON.stringify({ ...baseFile, comments: data.comments }),
	) as object;
	const reloaded = load(json);
	assert.deepEqual(reloaded.comments, [
		{
			id: "c1",
			taskId: 1,
			author: "Max",
			text: "Is this the right lens mount?",
			createdAt: "2026-12-07T00:00:00.000Z",
			resolved: false,
		},
	]);
	assert.deepEqual(reloaded.getComments(0), []);
});
