import {
	ParentToChildHorizontalGap,
	ParentToChildVerticalGap,
} from "./NodePositionsCalculator";
import { LineStyle, type Vector2 } from "./types";

/** Length of the S-curve along the depth axis. Matches the gap from a parent to its first child. */
export const ParentChildSigmoidWidth = ParentToChildHorizontalGap;
export const ParentChildSigmoidHeight = ParentToChildVerticalGap;
/** Radius of the rounded turns on a right-angle link. */
export const ElbowRadius = 8;

/**
 * A parent–child link from the parent's edge facing its children to the
 * child's edge facing the parent. `vertical` means depth runs down the map.
 * Without a style, top down uses right angles and rightward layouts use curves.
 */
export function parentChildCurvePath(
	start: Vector2,
	end: Vector2,
	vertical = false,
	lineStyle: LineStyle = vertical ? LineStyle.RightAngle : LineStyle.Curved,
): string {
	// Work along the depth axis (a) and across it (b), then write x y.
	const along = (v: Vector2) => (vertical ? v.y : v.x);
	const across = (v: Vector2) => (vertical ? v.x : v.y);
	const pt = (a: number, b: number) => (vertical ? `${b} ${a}` : `${a} ${b}`);
	const gap = vertical
		? ParentToChildVerticalGap
		: ParentToChildHorizontalGap;
	const [a1, b1, a2, b2] = [
		along(start),
		across(start),
		along(end),
		across(end),
	];
	return lineStyle === LineStyle.RightAngle
		? elbowPath(a1, b1, a2, b2, gap, pt)
		: sigmoidPath(a1, b1, a2, b2, gap, pt);
}

type PointWriter = (along: number, across: number) => string;

/**
 * An S-curve as long as the first-child gap, beside the child. Any extra
 * distance is a straight line on the parent side.
 */
function sigmoidPath(
	a1: number,
	b1: number,
	a2: number,
	b2: number,
	gap: number,
	pt: PointWriter,
): string {
	const span = Math.abs(a2 - a1);
	const towardParent = Math.sign(a2 - a1) || 1;
	const sigmoidStart = a2 - towardParent * Math.min(gap, span);
	const mid = (sigmoidStart + a2) / 2;
	const curve = `C ${pt(mid, b1)}, ${pt(mid, b2)}, ${pt(a2, b2)}`;
	if (span > gap) {
		return `M ${pt(a1, b1)} L ${pt(sigmoidStart, b1)} ${curve}`;
	}
	return `M ${pt(a1, b1)} ${curve}`;
}

/**
 * Flowchart link: out from the parent to a rail half a gap away, along the
 * rail, then into the child, with rounded turns. All children of one parent
 * share the rail. A child within 1px of straight ahead gets a straight line.
 */
function elbowPath(
	a1: number,
	b1: number,
	a2: number,
	b2: number,
	gap: number,
	pt: PointWriter,
): string {
	const db = b2 - b1;
	if (Math.abs(db) < 1) {
		return `M ${pt(a1, b1)} L ${pt(a2, b1)}`;
	}
	const rail = a1 + Math.min(gap / 2, Math.max(0, (a2 - a1) / 2));
	const r = Math.max(
		0,
		Math.min(ElbowRadius, Math.abs(db) / 2, rail - a1, a2 - rail),
	);
	const side = Math.sign(db);
	return [
		`M ${pt(a1, b1)}`,
		`L ${pt(rail - r, b1)}`,
		`Q ${pt(rail, b1)} ${pt(rail, b1 + side * r)}`,
		`L ${pt(rail, b2 - side * r)}`,
		`Q ${pt(rail, b2)} ${pt(rail + r, b2)}`,
		`L ${pt(a2, b2)}`,
	].join(" ");
}
