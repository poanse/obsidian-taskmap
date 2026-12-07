import * as assert from "node:assert/strict";
import { test } from "node:test";
import { NoTaskId } from "../src/NodePositionsCalculator";
import { ProjectData } from "../src/data/ProjectData.svelte";
import { parseProjectFileJson } from "../src/data/ProjectDataSchema";
import {
	defaultLineStyle,
	LAYOUT_CYCLE,
	LAYOUT_LABELS,
	layoutButtonTooltip,
	lineStyleButtonTooltip,
	nextLayout,
	otherLineStyle,
} from "../src/layoutOptions";
import {
	ParentChildSigmoidHeight,
	ParentChildSigmoidWidth,
	parentChildCurvePath,
} from "../src/parentChildCurve";
import { LayoutChoice, LineStyle, StatusCode } from "../src/types";

if (!("$state" in globalThis)) {
	Object.defineProperty(globalThis, "$state", {
		value: <T>(value: T) => value,
	});
}

void test("the layout button cycles tree, top down, double row, then back", () => {
	assert.equal(nextLayout(LayoutChoice.Tree), LayoutChoice.TopDown);
	assert.equal(nextLayout(LayoutChoice.TopDown), LayoutChoice.DoubleRow);
	assert.equal(nextLayout(LayoutChoice.DoubleRow), LayoutChoice.Tree);
	const all = Object.values(LayoutChoice);
	assert.deepEqual([...LAYOUT_CYCLE].sort(), [...all].sort());
	all.forEach((layout) => assert.ok(LAYOUT_LABELS[layout]));
	assert.equal(
		layoutButtonTooltip(LayoutChoice.Tree),
		"Layout: Tree (click for Top down)",
	);
});

void test("the line style button swaps styles and names both in its tooltip", () => {
	assert.equal(otherLineStyle(LineStyle.RightAngle), LineStyle.Curved);
	assert.equal(otherLineStyle(LineStyle.Curved), LineStyle.RightAngle);
	assert.equal(
		lineStyleButtonTooltip(LineStyle.RightAngle),
		"Lines: Right-angle (click for Curved)",
	);
	assert.equal(
		lineStyleButtonTooltip(LineStyle.Curved),
		"Lines: Curved (click for Right-angle)",
	);
});

const file = (extra: object) => ({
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
	],
	curTaskId: 1,
	...extra,
});
const load = (extra: object) =>
	new ProjectData(parseProjectFileJson(file(extra)));

void test("a map without a line style follows its layout: right angles for top down, curves otherwise", () => {
	assert.equal(defaultLineStyle(LayoutChoice.TopDown), LineStyle.RightAngle);
	assert.equal(
		load({ layout: "top-down" }).getLineStyle(),
		LineStyle.RightAngle,
	);
	assert.equal(load({ layout: "tree" }).getLineStyle(), LineStyle.Curved);
	assert.equal(
		load({ layout: "double-row" }).getLineStyle(),
		LineStyle.Curved,
	);
	assert.equal(load({}).getLineStyle(), LineStyle.Curved);
	// Still unset, so switching layout switches the default.
	const data = load({ layout: "tree" });
	data.setLayout(LayoutChoice.TopDown);
	assert.equal(data.getLineStyle(), LineStyle.RightAngle);
	assert.equal(data.lineStyle, undefined);
});

void test("a chosen line style is kept across layouts, and an unknown one falls back to the default", () => {
	assert.equal(
		load({ layout: "top-down", lineStyle: "curved" }).getLineStyle(),
		LineStyle.Curved,
	);
	assert.equal(
		load({ layout: "tree", lineStyle: "right-angle" }).getLineStyle(),
		LineStyle.RightAngle,
	);
	assert.equal(
		load({ layout: "tree", lineStyle: "wavy" }).getLineStyle(),
		LineStyle.Curved,
	);
	const data = load({ layout: "tree" });
	data.setLineStyle(LineStyle.RightAngle);
	data.setLayout(LayoutChoice.DoubleRow);
	assert.equal(data.getLineStyle(), LineStyle.RightAngle);
	const saved = JSON.parse(
		JSON.stringify({
			...file({}),
			layout: data.layout,
			lineStyle: data.lineStyle,
		}),
	) as object;
	assert.equal(
		new ProjectData(parseProjectFileJson(saved)).getLineStyle(),
		LineStyle.RightAngle,
	);
});

void test("right-angle links in a rightward layout turn on a rail half a gap right of the parent", () => {
	assert.equal(
		parentChildCurvePath(
			{ x: 280, y: 40 },
			{ x: 400, y: 200 },
			false,
			LineStyle.RightAngle,
		),
		"M 280 40 L 332 40 Q 340 40 340 48 L 340 192 Q 340 200 348 200 L 400 200",
	);
	assert.equal(
		parentChildCurvePath(
			{ x: 280, y: 40 },
			{ x: 400, y: 40.4 },
			false,
			LineStyle.RightAngle,
		),
		"M 280 40 L 400 40",
	);
});

void test("curved links in top down are the rightward S-curve turned to run downwards", () => {
	const start = { x: 140, y: 80 };
	const end = { x: 400, y: 400 };
	const sigmoidStart = end.y - ParentChildSigmoidHeight;
	const mid = (sigmoidStart + end.y) / 2;
	assert.equal(
		parentChildCurvePath(start, end, true, LineStyle.Curved),
		`M 140 80 L 140 ${sigmoidStart} C 140 ${mid}, 400 ${mid}, 400 400`,
	);
});

void test("curved rightward links are unchanged when the style is given", () => {
	const start = { x: 280, y: 40 };
	const end = { x: 800, y: 100 };
	assert.equal(
		parentChildCurvePath(start, end, false, LineStyle.Curved),
		parentChildCurvePath(start, end),
	);
	assert.ok(
		parentChildCurvePath(start, end).includes(
			`L ${end.x - ParentChildSigmoidWidth} 40`,
		),
	);
});
