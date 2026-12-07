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

export type DragBox = { position: Vector2; size: Vector2 };

export type NestCandidate = DragBox & {
	id: TaskId;
	/** Boxes of the candidate's current children, so its whole child row counts. */
	children: DragBox[];
};

/** Extra reach for the task already highlighted, so the highlight doesn't flicker at an edge. */
export const NEST_STICKINESS = 12;

/**
 * The task a dragged card would become a child of if dropped now, if any.
 *
 * A task's child area starts at its far edge along the depth axis (bottom in
 * top down, right otherwise) and reaches one gap and one card beyond it.
 * Across the depth axis it spans the task and its current children. The
 * dragged card's near edge must have cleared the task's far edge and its
 * centre must lie in that span, so sliding a card along its own row of
 * siblings never nests it.
 */
export function nestTarget(
	dragged: DragBox,
	candidates: NestCandidate[],
	vertical: boolean,
	gap: number,
	current?: TaskId,
): TaskId | undefined {
	const along = (v: Vector2) => (vertical ? v.y : v.x);
	const across = (v: Vector2) => (vertical ? v.x : v.y);
	const lead = along(dragged.position);
	const centre = across(dragged.position) + across(dragged.size) / 2;

	let best: { id: TaskId; depth: number; offset: number } | undefined;
	for (const c of candidates) {
		const slack = c.id === current ? NEST_STICKINESS : 0;
		const farEdge = along(c.position) + along(c.size);
		const depth = lead - farEdge;
		if (depth < -slack || depth > gap + along(c.size) + slack) {
			continue;
		}
		const boxes = [c, ...c.children];
		const start = Math.min(...boxes.map((b) => across(b.position)));
		const end = Math.max(
			...boxes.map((b) => across(b.position) + across(b.size)),
		);
		if (centre < start - slack || centre > end + slack) {
			continue;
		}
		const offset = Math.abs(
			centre - (across(c.position) + across(c.size) / 2),
		);
		if (
			best === undefined ||
			depth < best.depth ||
			(depth === best.depth && offset < best.offset)
		) {
			best = { id: c.id, depth: Math.max(depth, 0), offset };
		}
	}
	return best?.id;
}

/**
 * Priority to insert a dropped task at among its new siblings, from where its
 * centre sits across the depth axis. Undefined means after the last sibling.
 */
export function insertPriority(
	dragged: DragBox,
	siblings: Array<DragBox & { priority: number }>,
	vertical: boolean,
): number | undefined {
	const centre = (b: DragBox) =>
		vertical ? b.position.x + b.size.x / 2 : b.position.y + b.size.y / 2;
	const before = [...siblings].sort((a, b) => a.priority - b.priority);
	const next = before.find((s) => centre(s) > centre(dragged));
	return next?.priority;
}
