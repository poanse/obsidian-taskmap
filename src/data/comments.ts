import type { TaskId } from "../types";

/**
 * One note on a task. Saved as plain JSON in the .taskmap file, so a person in
 * Obsidian and an agent editing the file can share a thread.
 */
export type TaskComment = {
	id: string;
	taskId: TaskId;
	author: string;
	text: string;
	/** ISO 8601 time. May be empty in a hand-written comment. */
	createdAt: string;
	resolved: boolean;
};

/** A comment as it may appear on disk: only taskId and text are required. */
export type TaskCommentInput = {
	id?: string;
	taskId: TaskId;
	author?: string;
	text: string;
	createdAt?: string;
	resolved?: boolean;
};

/** Author shown when a comment has none and no name is set in settings. */
export const DEFAULT_COMMENT_AUTHOR = "Me";

/**
 * Fills in what a hand-written comment left out. A missing or repeated id gets
 * a fresh one, so every comment can be edited and resolved on its own.
 */
export function normaliseComments(raw: TaskCommentInput[]): TaskComment[] {
	const used = new Set<string>();
	const pending: number[] = [];
	const result = raw.map((c, idx) => {
		const id = c.id?.trim() ?? "";
		if (id === "" || used.has(id)) {
			pending.push(idx);
		} else {
			used.add(id);
		}
		return {
			id,
			taskId: c.taskId,
			author: c.author ?? "",
			text: c.text,
			createdAt: c.createdAt ?? "",
			resolved: c.resolved ?? false,
		};
	});
	for (const idx of pending) {
		result[idx].id = nextCommentId(used);
		used.add(result[idx].id);
	}
	return result;
}

/** The lowest free id of the form c1, c2, ... */
export function nextCommentId(used: Iterable<string>): string {
	const taken = new Set(used);
	let n = 1;
	while (taken.has(`c${n}`)) {
		n++;
	}
	return `c${n}`;
}

export function createComment(
	existing: TaskComment[],
	taskId: TaskId,
	author: string,
	text: string,
	now: Date = new Date(),
): TaskComment {
	return {
		id: nextCommentId(existing.map((c) => c.id)),
		taskId,
		author: author.trim() || DEFAULT_COMMENT_AUTHOR,
		text,
		createdAt: now.toISOString(),
		resolved: false,
	};
}
