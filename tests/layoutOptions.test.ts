import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
	LAYOUT_LABELS,
	VIEW_OPTIONS,
	viewOptionForKey,
} from "../src/layoutOptions";
import { LayoutChoice } from "../src/types";

void test("view options list tree, top down and double row, in that order", () => {
	assert.deepEqual(
		VIEW_OPTIONS.map((o) => o.label),
		["Tree (left to right)", "Top-down (flowchart)", "Double row"],
	);
	assert.deepEqual(
		VIEW_OPTIONS.map((o) => o.layout),
		[LayoutChoice.Tree, LayoutChoice.TopDown, LayoutChoice.DoubleRow],
	);
});

void test("every layout is a view option once and has a settings label", () => {
	const all = Object.values(LayoutChoice);
	assert.deepEqual(VIEW_OPTIONS.map((o) => o.layout).sort(), [...all].sort());
	for (const layout of all) {
		assert.ok(LAYOUT_LABELS[layout]);
	}
});

void test("keys 1 to 3 pick a view option; other keys pick none", () => {
	assert.equal(viewOptionForKey("1"), LayoutChoice.Tree);
	assert.equal(viewOptionForKey("2"), LayoutChoice.TopDown);
	assert.equal(viewOptionForKey("3"), LayoutChoice.DoubleRow);
	for (const key of ["0", "4", "a", "Enter", " "]) {
		assert.equal(viewOptionForKey(key), undefined, key);
	}
});
