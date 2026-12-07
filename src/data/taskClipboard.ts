import { StatusCode, type TaskData, type TaskId } from "../types";

/** A copied task and its subtasks, without ids, ready to paste anywhere. */
export type ClipNode = {
	name: string;
	path?: string;
	status: StatusCode;
	hidden: boolean;
	children: ClipNode[];
};

/** Longest outline turned into tasks by one paste. */
export const MAX_PASTED_TASKS = 500;

/** Copies a task and its live subtasks, in priority order. */
export function snapshotBranch(
	getTask: (id: TaskId) => TaskData,
	getChildren: (id: TaskId) => TaskId[],
	taskId: TaskId,
): ClipNode {
	const task = getTask(taskId);
	const children = getChildren(taskId)
		.map((id) => getTask(id))
		.filter((t) => !t.deleted)
		.sort((a, b) => a.priority - b.priority)
		.map((t) => snapshotBranch(getTask, getChildren, t.taskId));
	return {
		name: task.name,
		...(task.path === undefined ? {} : { path: task.path }),
		status: task.status,
		hidden: task.hidden,
		children,
	};
}

export function countNodes(nodes: ClipNode[]): number {
	return nodes.reduce((sum, n) => sum + 1 + countNodes(n.children), 0);
}

const CHECKBOX: Record<string, StatusCode> = {
	" ": StatusCode.READY,
	"/": StatusCode.IN_PROGRESS,
	x: StatusCode.DONE,
	X: StatusCode.DONE,
};

/**
 * Markdown outline for the system clipboard: one tab-indented list item per
 * task, with a checkbox for done and in-progress tasks.
 */
export function outlineText(nodes: ClipNode[]): string {
	const lines: string[] = [];
	const walk = (node: ClipNode, depth: number) => {
		const box =
			node.status === StatusCode.DONE
				? "[x] "
				: node.status === StatusCode.IN_PROGRESS
					? "[/] "
					: "";
		const name = node.name.replace(/\s*\n\s*/g, " ");
		lines.push(`${"\t".repeat(depth)}- ${box}${name}`);
		node.children.forEach((child) => walk(child, depth + 1));
	};
	nodes.forEach((node) => walk(node, 0));
	return lines.join("\n");
}

/**
 * Turns pasted text into tasks. Each non-empty line is a task; deeper
 * indentation makes it a subtask of the line above. List markers and
 * headings are dropped, and a checkbox sets the status.
 */
export function parseOutline(text: string): ClipNode[] {
	const roots: ClipNode[] = [];
	const stack: Array<{ indent: number; node: ClipNode }> = [];
	let count = 0;
	for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
		if (raw.trim() === "" || count >= MAX_PASTED_TASKS) {
			continue;
		}
		const indent = raw.replace(/\t/g, "    ").search(/\S/);
		let line = raw.trim().replace(/^(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/, "");
		let status = StatusCode.READY;
		const box = /^\[(.)\]\s*/.exec(line);
		if (box && box[1] in CHECKBOX) {
			status = CHECKBOX[box[1]];
			line = line.slice(box[0].length);
		}
		if (line === "") {
			continue;
		}
		const node: ClipNode = {
			name: line,
			status,
			hidden: false,
			children: [],
		};
		count++;
		while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
			stack.pop();
		}
		if (stack.length === 0) {
			roots.push(node);
		} else {
			stack[stack.length - 1].node.children.push(node);
		}
		stack.push({ indent, node });
	}
	return roots;
}
