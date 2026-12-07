import type { TaskId, Vector2 } from "./types";

/**
 * A dragged task's place among its siblings in reading order: top to bottom
 * when siblings form a column, left to right when they form a row (top down).
 */
export function placeInLine(
	siblings: Array<{ id: TaskId; position: Vector2 }>,
	draggedId: TaskId,
	vertical: boolean,
): number {
	const key = (p: Vector2) => (vertical ? p.x : p.y);
	return [...siblings]
		.sort((a, b) => key(a.position) - key(b.position))
		.findIndex((s) => s.id === draggedId);
}
