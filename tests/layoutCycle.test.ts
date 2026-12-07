import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
	LAYOUT_CYCLE,
	LAYOUT_LABELS,
	layoutButtonTooltip,
	nextLayout,
} from "../src/layoutCycle";
import { LayoutChoice } from "../src/types";

void test("the layout button cycles tree, top down, double row, then back", () => {
	assert.equal(nextLayout(LayoutChoice.Tree), LayoutChoice.TopDown);
	assert.equal(nextLayout(LayoutChoice.TopDown), LayoutChoice.DoubleRow);
	assert.equal(nextLayout(LayoutChoice.DoubleRow), LayoutChoice.Tree);
});

void test("every layout is in the cycle once and has a label", () => {
	const all = Object.values(LayoutChoice);
	assert.deepEqual([...LAYOUT_CYCLE].sort(), [...all].sort());
	for (const layout of all) {
		assert.ok(LAYOUT_LABELS[layout]);
	}
});

void test("the tooltip names the current layout and the next one", () => {
	assert.equal(
		layoutButtonTooltip(LayoutChoice.Tree),
		"Layout: Tree (click for Top down)",
	);
});
