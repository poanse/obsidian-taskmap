import {
	ParentToChildHorizontalGap,
	ParentToChildVerticalGap,
} from "./NodePositionsCalculator";
import type { Vector2 } from "./types";

/** Width of the S-curve. Matches the gap from a parent to its first child. */
export const ParentChildSigmoidWidth = ParentToChildHorizontalGap;
/** Height of the S-curve in the top-down layout. */
export const ParentChildSigmoidHeight = ParentToChildVerticalGap;

/**
 * A parent–child link is an S-curve of `ParentChildSigmoidWidth`.
 * Any extra horizontal distance is a straight line on the parent side.
 * When vertical, the same curve runs downwards from the parent's bottom edge.
 */
export function parentChildCurvePath(
	start: Vector2,
	end: Vector2,
	vertical = false,
): string {
	// Work along the depth axis (a) and across it (b), then write x y.
	const along = (v: Vector2) => (vertical ? v.y : v.x);
	const across = (v: Vector2) => (vertical ? v.x : v.y);
	const pt = (a: number, b: number) => (vertical ? `${b} ${a}` : `${a} ${b}`);
	const sigmoidLimit = vertical
		? ParentChildSigmoidHeight
		: ParentChildSigmoidWidth;

	const [a1, b1, a2, b2] = [
		along(start),
		across(start),
		along(end),
		across(end),
	];
	const span = Math.abs(a2 - a1);
	const towardParent = Math.sign(a2 - a1) || 1;
	const sigmoidLength = Math.min(sigmoidLimit, span);
	const sigmoidStart = a2 - towardParent * sigmoidLength;
	const mid = (sigmoidStart + a2) / 2;
	const curve = `C ${pt(mid, b1)}, ${pt(mid, b2)}, ${pt(a2, b2)}`;
	if (span > sigmoidLimit) {
		return `M ${pt(a1, b1)} L ${pt(sigmoidStart, b1)} ${curve}`;
	}
	return `M ${pt(a1, b1)} ${curve}`;
}
