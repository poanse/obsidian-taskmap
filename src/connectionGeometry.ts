import type { Vector2 } from "./types";

/**
 * Where a connection meets a task. Facing the deeper side means the right edge
 * in a rightward layout and the bottom edge in a top-down one; otherwise the
 * opposite edge. The point is centred on that edge.
 */
export function connectionAnchor(
	position: Vector2,
	size: Vector2,
	facesDeeper: boolean,
	vertical: boolean,
): Vector2 {
	if (vertical) {
		return {
			x: position.x + size.x / 2,
			y: position.y + (facesDeeper ? size.y : 0),
		};
	}
	return {
		x: position.x + (facesDeeper ? size.x : 0),
		y: position.y + size.y / 2,
	};
}

/** Shortens the last segment so the arrowhead tip lands on the task edge. */
const ARROW_SHIFT = 5;

/**
 * A blocker arrow leaves the start along the depth axis, turns at `elbow`
 * (a coordinate on that axis), crosses over, and turns back into the end.
 * Both turns are rounded with `cornerRadius`.
 */
export function blockerPath(
	start: Vector2,
	end: Vector2,
	elbow: number,
	vertical = false,
	cornerRadius = 10,
): string {
	const along = (v: Vector2) => (vertical ? v.y : v.x);
	const across = (v: Vector2) => (vertical ? v.x : v.y);
	const pt = (a: number, b: number) => (vertical ? `${b},${a}` : `${a},${b}`);
	const [a1, b1, a2, b2] = [
		along(start),
		across(start),
		along(end),
		across(end),
	];

	const round = (delta: number) =>
		Math.abs(delta) > cornerRadius ? Math.sign(delta) * cornerRadius : 0;
	const d1 = round(elbow - a1);
	const d2 = round(b2 - b1);
	const d3 = round(a2 - elbow);
	const arrowShift = (a2 > a1 ? -1 : 1) * ARROW_SHIFT;

	return [
		`M ${pt(a1, b1)}`,
		`L ${pt(elbow - d1, b1)}`,
		`Q ${pt(elbow, b1)} ${pt(elbow, b1 + d2)}`,
		`L ${pt(elbow, b2 - d2)}`,
		`Q ${pt(elbow, b2)} ${pt(elbow + d3, b2)}`,
		`L ${pt(a2 + arrowShift, b2)}`,
	].join(" ");
}
