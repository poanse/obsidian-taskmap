import {
	ParentToChildHorizontalGap,
	ParentToChildVerticalGap,
} from "./NodePositionsCalculator";
import type { Vector2 } from "./types";

/** Width of the S-curve. Matches the gap from a parent to its first child. */
export const ParentChildSigmoidWidth = ParentToChildHorizontalGap;
/** Radius of the rounded turns on a top-down link. */
export const ElbowRadius = 8;

/**
 * A parent–child link. Rightward layouts use an S-curve of
 * `ParentChildSigmoidWidth`, with any extra horizontal distance a straight
 * line on the parent side. Top down uses right angles; see `elbowPath`.
 */
export function parentChildCurvePath(
	start: Vector2,
	end: Vector2,
	vertical = false,
): string {
	if (vertical) {
		return elbowPath(start, end);
	}
	const span = Math.abs(end.x - start.x);
	const towardParent = Math.sign(end.x - start.x) || 1;
	const sigmoidWidth = Math.min(ParentChildSigmoidWidth, span);
	const sigmoidStartX = end.x - towardParent * sigmoidWidth;
	const midX = (sigmoidStartX + end.x) / 2;
	const curve = `C ${midX} ${start.y}, ${midX} ${end.y}, ${end.x} ${end.y}`;
	if (span > ParentChildSigmoidWidth) {
		return `M ${start.x} ${start.y} L ${sigmoidStartX} ${start.y} ${curve}`;
	}
	return `M ${start.x} ${start.y} ${curve}`;
}

/**
 * Flowchart link: down from the parent to a rail half a row gap below it,
 * across the rail, then down into the child, with rounded turns. All children
 * of one parent share the rail. A child within 1px of straight below gets a
 * straight line.
 */
export function elbowPath(start: Vector2, end: Vector2): string {
	const dx = end.x - start.x;
	if (Math.abs(dx) < 1) {
		return `M ${start.x} ${start.y} L ${start.x} ${end.y}`;
	}
	const drop = end.y - start.y;
	const railY =
		start.y + Math.min(ParentToChildVerticalGap / 2, Math.max(0, drop / 2));
	const r = Math.max(
		0,
		Math.min(ElbowRadius, Math.abs(dx) / 2, railY - start.y, end.y - railY),
	);
	const side = Math.sign(dx);
	return [
		`M ${start.x} ${start.y}`,
		`L ${start.x} ${railY - r}`,
		`Q ${start.x} ${railY} ${start.x + side * r} ${railY}`,
		`L ${end.x - side * r} ${railY}`,
		`Q ${end.x} ${railY} ${end.x} ${railY + r}`,
		`L ${end.x} ${end.y}`,
	].join(" ");
}
