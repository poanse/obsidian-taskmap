import {
	type BlockerPair,
	isLayoutChoice,
	isLineStyle,
	LayoutChoice,
	type LineStyle,
	StatusCode,
	type TaskData,
	type TaskId,
	type Vector2,
} from "../types";
import { SvelteMap } from "svelte/reactivity";
import { NoTaskId, RootTaskId } from "../NodePositionsCalculator";
import { doubleRowOfPriority } from "../layoutGrid";
import {
	TASKMAP_FILE_SCHEMA_VERSION,
	type ProjectFileParsed,
} from "./ProjectDataSchema";
import { createComment, type TaskComment } from "./comments";
import { defaultLineStyle } from "../layoutOptions";

export class ProjectData {
	// cannot use just SvelteMap<TaskId, Task> because it breaks reactivity
	tasks: Array<TaskData>;
	taskIndexCache = new SvelteMap<TaskId, number>();
	readonly childrenCache = new SvelteMap<TaskId, TaskId[]>();
	readonly ancestorsCache = new SvelteMap<TaskId, TaskId[]>();
	readonly descendantsCache = new SvelteMap<TaskId, TaskId[]>();
	tasksViewUpdateCounter: number;
	connectionsViewUpdateCounter: number;
	blockerPairs: Array<BlockerPair>;
	folderPath: string | undefined;
	curTaskId = RootTaskId;
	taskSizeOverrides: SvelteMap<TaskId, Vector2>;
	layout: LayoutChoice;
	compact: boolean;
	/** Undefined until chosen; see getLineStyle. */
	lineStyle: LineStyle | undefined;
	comments: TaskComment[];

	public static getDefault(): ProjectData {
		return new ProjectData({
			schemaVersion: TASKMAP_FILE_SCHEMA_VERSION,
			tasks: new Array<TaskData>(),
			blockerPairs: new Array<BlockerPair>(),
			folderPath: undefined,
			curTaskId: 0,
			taskSizeOverrides: [],
		});
	}

	constructor(obj: ProjectFileParsed) {
		// persistent data from disk
		this.tasks = $state(obj.tasks);
		this.blockerPairs = $state(obj.blockerPairs ?? []);
		this.folderPath = obj.folderPath;
		// Reactive, so curves and buttons follow a layout switch at once.
		this.layout = $state(
			isLayoutChoice(obj.layout) ? obj.layout : LayoutChoice.Tree,
		);
		this.compact = obj.compact ?? true;
		this.lineStyle = $state(
			isLineStyle(obj.lineStyle) ? obj.lineStyle : undefined,
		);
		this.comments = $state(obj.comments ?? []);
		this.curTaskId = obj.curTaskId;
		this.taskSizeOverrides = new SvelteMap(
			(obj.taskSizeOverrides ?? []).map(({ taskId, x, y }) => [
				taskId,
				{ x, y },
			]),
		);
		// temporary in-memory properties
		this.tasksViewUpdateCounter = $state(0);
		this.connectionsViewUpdateCounter = $state(0);
		// root task must always be present
		if (this.tasks.length == 0) {
			this.addRootTask();
		}
		// initialize auxiliary data structures
		this.rebuildCaches();
		// older versions never recalculated the root's status
		this.recalcStatusRecursive(RootTaskId);
		// Priorities run 0..n-1 under every parent. Older versions and hand
		// edits can leave gaps or duplicates.
		this.tasks.forEach((t) => this.recalcPriorities(t.taskId));
	}

	public updateTasksView() {
		this.tasksViewUpdateCounter += 1;
		this.updateConnectionsView();
	}

	public updateConnectionsView() {
		this.connectionsViewUpdateCounter += 1;
	}

	public rebuildCaches() {
		this.taskIndexCache.clear();
		this.tasks.forEach((value, index) => {
			this.taskIndexCache.set(value.taskId, index);
		});
		// Order matters: descendants rely on ancestors, and ancestors rely on children.
		this.rebuildChildrenCache();
		this.rebuildAncestorsCache();
		this.rebuildDescendantsCache();
	}

	// Keep the same SvelteMap instances. Replacing them drops UI subscribers,
	// so controls that depend on children (the hide-branch button) stay stale
	// after a reparent until something else remounts the task.
	private writeCache<K, V>(
		cache: SvelteMap<K, V>,
		entries: Iterable<readonly [K, V]>,
	) {
		cache.clear();
		for (const [key, value] of entries) {
			cache.set(key, value);
		}
	}

	private rebuildChildrenCache() {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local scratch map, copied into the reactive cache
		const next = new Map<TaskId, TaskId[]>();
		for (const task of this.getTasks()) {
			const children = next.get(task.parentId);
			if (children === undefined) {
				next.set(task.parentId, [task.taskId]);
			} else {
				children.push(task.taskId);
			}
		}
		this.writeCache(this.childrenCache, next);
	}

	// Rebuild ancestors by traversing childrenCache top-down from root.
	private rebuildAncestorsCache() {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local scratch map, copied into the reactive cache
		const next = new Map<TaskId, TaskId[]>();
		const queue: TaskId[] = [RootTaskId];

		while (queue.length > 0) {
			const taskId = queue.shift();
			if (taskId === undefined) {
				continue;
			}
			const task = this.getTask(taskId);
			if (task.depth === 0) {
				next.set(taskId, []);
			} else {
				const parentAncestors = next.get(task.parentId) ?? [];
				next.set(taskId, [task.parentId, ...parentAncestors]);
			}
			queue.push(...(this.childrenCache.get(taskId) ?? []));
		}
		this.writeCache(this.ancestorsCache, next);
	}

	private rebuildDescendantsCache() {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local scratch map, copied into the reactive cache
		const next = new Map<TaskId, TaskId[]>();

		for (const task of this.getTasks()) {
			next.set(task.taskId, [task.taskId]);
		}

		for (const taskId of this.tasks.keys()) {
			for (const ancestorId of this.getAncestorIds(taskId)) {
				const descendants = next.get(ancestorId);
				if (descendants !== undefined) {
					descendants.push(taskId);
				}
			}
		}
		this.writeCache(this.descendantsCache, next);
	}

	public addTask(task: TaskData) {
		this.tasks.push(task);
		this.rebuildCaches();
		this.updateTasksView();
		this.curTaskId++;
	}

	public removeTask() {
		const task = this.tasks.pop();
		if (task) {
			this.rebuildCaches();
			this.updateTasksView();
			this.curTaskId--;
		}
	}

	public addRootTask() {
		const task = {
			taskId: this.curTaskId,
			parentId: NoTaskId,
			status: StatusCode.DRAFT,
			name: "root",
			priority: 0,
			depth: 0,
			deleted: false,
			hidden: false,
		};
		this.addTask(task);
	}

	public getDescendantIds(taskId: number) {
		return this.descendantsCache.get(taskId) ?? [taskId];
	}

	public getAncestors(taskId: number) {
		return this.getAncestorIds(taskId).map((id) => this.getTask(id));
	}

	public getAncestorIds(taskId: number) {
		return [...(this.ancestorsCache.get(taskId) ?? [])];
	}

	public isAncestorOf(taskId: TaskId, candidate: TaskId) {
		return this.getAncestorIds(taskId).includes(candidate);
	}

	public isDescendantOf(taskId: TaskId, candidate: TaskId) {
		return this.getDescendantIds(taskId).includes(candidate);
	}

	public getChildren(taskId: number, includeDeleted: boolean = false) {
		const childIds = this.childrenCache.get(taskId) ?? [];
		if (includeDeleted) {
			return [...childIds];
		}
		return childIds.filter((id) => !this.getTask(id).deleted);
	}

	public getTask(taskId: number) {
		const res = this.tasks[this.taskIndexCache.get(taskId)!];
		if (res) {
			return res;
		} else {
			throw new Error(`No task found with id ${taskId}`);
		}
	}

	public getTasks(includeDeleted: boolean = false) {
		return [...this.tasks.values()].filter(
			(t) => includeDeleted || !t.deleted,
		);
	}

	public isTaskDeleted(taskId: number) {
		return this.getTask(taskId).deleted;
	}

	// Normalize a parent's child priorities and refresh its status upward.
	public recalcParent(parentId: TaskId) {
		this.recalcPriorities(parentId);
		this.recalcStatusRecursive(parentId);
	}

	public reparentChild(
		taskId: TaskId,
		newParentId: TaskId,
		insertPriority?: number,
	) {
		this.reparentChildren([taskId], newParentId, insertPriority);
	}

	/**
	 * Reparent tasks under newParentId with a single cache rebuild. Updates
	 * subtree depths and inserts the batch into the new parent's priority
	 * ordering, preserving the batch's own relative order while existing
	 * siblings shift to make room. When insertPriority is omitted the batch is
	 * appended after the current siblings.
	 *
	 * When taskIds is empty, recalcParent runs for newParentId and its parent.
	 */
	public reparentChildren(
		taskIds: TaskId[],
		newParentId: TaskId,
		insertPriority?: number,
	) {
		const oldParentIds: TaskId[] = [];
		for (const taskId of taskIds) {
			const parentId = this.getTask(taskId).parentId;
			if (!oldParentIds.includes(parentId)) {
				oldParentIds.push(parentId);
			}
		}
		if (taskIds.length > 0) {
			// Capture the batch's relative order before assigning new priorities.
			const ordered = [...taskIds].sort(
				(a, b) => this.getTask(a).priority - this.getTask(b).priority,
			);
			for (const taskId of taskIds) {
				this.getTask(taskId).parentId = newParentId;
			}
			this.rebuildCaches();
			for (const taskId of taskIds) {
				this.getDescendantIds(taskId).forEach((descendantId) => {
					const descendant = this.getTask(descendantId);
					descendant.depth =
						this.getTask(descendant.parentId).depth + 1;
				});
			}
			const siblings = this.getChildren(newParentId).filter(
				(id) => !taskIds.includes(id),
			);
			const insertAt =
				insertPriority ??
				siblings.reduce(
					(max, id) => Math.max(max, this.getTask(id).priority + 1),
					0,
				);
			if (
				insertPriority !== undefined &&
				this.isDoubleRowRoot(newParentId)
			) {
				this.insertOnDoubleRow(siblings, ordered, insertAt);
			} else {
				siblings.forEach((id) => {
					const sibling = this.getTask(id);
					if (sibling.priority >= insertAt) {
						sibling.priority += taskIds.length;
					}
				});
				ordered.forEach((id, idx) => {
					this.getTask(id).priority = insertAt + idx;
				});
			}
		}
		const parentsToRecalc: TaskId[] = [];
		const addParent = (parentId: TaskId) => {
			if (!parentsToRecalc.includes(parentId)) {
				parentsToRecalc.push(parentId);
			}
		};
		addParent(newParentId);
		oldParentIds.forEach(addParent);
		if (taskIds.length === 0) {
			const parentId = this.getTask(newParentId).parentId;
			if (parentId !== NoTaskId) {
				addParent(parentId);
			}
		}
		for (const parentId of parentsToRecalc) {
			this.recalcParent(parentId);
		}
	}

	public recalcStatusRecursive(taskId: TaskId) {
		if (taskId == NoTaskId) {
			return;
		}
		const task = this.getTask(taskId);
		if (task.status == StatusCode.DRAFT) {
			return;
		}
		task.status = this.calculateStatus(taskId);
		this.recalcStatusRecursive(task.parentId);
	}

	public calculateStatus(taskId: TaskId) {
		const children = this.getChildren(taskId).map((x) => this.getTask(x));
		if (children.length === 0) {
			return this.getTask(taskId).status;
		}
		const counts = [0, 0, 0, 0];
		children.forEach((t) => (counts[t.status] += 1));
		if (counts[StatusCode.DONE] == children.length) {
			return StatusCode.DONE;
		} else if (counts[StatusCode.DONE] > 0) {
			return StatusCode.IN_PROGRESS;
		} else if (counts[StatusCode.IN_PROGRESS] > 0) {
			return StatusCode.IN_PROGRESS;
		} else {
			// Draft is never calculated: a Draft parent means the user chose it.
			return StatusCode.READY;
		}
	}

	public setPriority(taskId: TaskId, newPriority: number) {
		const task = this.getTask(taskId);
		const oldPriority = task.priority;
		if (oldPriority === newPriority) {
			return;
		}
		// Root children of a double row sit on a grid: even priorities are the
		// first row, odd priorities the second. A move along one row or column
		// must not push the other tasks onto a different row.
		if (
			this.layout === LayoutChoice.DoubleRow &&
			task.parentId === RootTaskId
		) {
			if (oldPriority % 2 === newPriority % 2) {
				this.shiftSiblingPriorities(task, oldPriority, newPriority, 2);
				return;
			}
			this.swapPriority(task, newPriority);
			return;
		}
		this.shiftSiblingPriorities(task, oldPriority, newPriority, 1);
	}

	/** Exchange places with the sibling that currently has `newPriority`. */
	private swapPriority(task: TaskData, newPriority: number) {
		const displacedId = this.getChildren(task.parentId).find(
			(id) =>
				id !== task.taskId && this.getTask(id).priority === newPriority,
		);
		const oldPriority = task.priority;
		task.priority = newPriority;
		if (displacedId !== undefined) {
			this.getTask(displacedId).priority = oldPriority;
		}
	}

	/**
	 * Move `task` to `newPriority` and close the gap.
	 * `stride` 1 shifts every sibling in between; `stride` 2 shifts only the same row.
	 */
	private shiftSiblingPriorities(
		task: TaskData,
		oldPriority: number,
		newPriority: number,
		stride: number,
	) {
		task.priority = newPriority;
		this.getChildren(task.parentId)
			.filter((id) => id !== task.taskId)
			.forEach((childId) => {
				const child = this.getTask(childId);
				const childPriority = child.priority;
				if ((childPriority - oldPriority) % stride !== 0) {
					return;
				}
				if (
					newPriority > oldPriority &&
					childPriority >= oldPriority &&
					childPriority <= newPriority
				) {
					child.priority -= stride;
				} else if (
					newPriority < oldPriority &&
					childPriority >= newPriority &&
					childPriority <= oldPriority
				) {
					child.priority += stride;
				}
			});
	}

	/** Pack the children's priorities to 0..n-1, keeping their order. */
	public recalcPriorities(parentId: TaskId) {
		if (this.isDoubleRowRoot(parentId)) {
			this.packDoubleRow(parentId);
			return;
		}
		this.getChildren(parentId)
			.map((tId) => this.getTask(tId))
			.sort((a, b) => a.priority - b.priority)
			.forEach((t, idx) => {
				t.priority = idx;
			});
	}

	private isDoubleRowRoot(parentId: TaskId): boolean {
		return (
			this.layout === LayoutChoice.DoubleRow && parentId === RootTaskId
		);
	}

	/**
	 * Pack to 0..n-1 while keeping each task on its row and in its order.
	 * Packed priorities give the top row ceil(n/2) tasks, so when a row is too
	 * long its last tasks move to the end of the other row.
	 */
	private packDoubleRow(parentId: TaskId) {
		const children = this.getChildren(parentId)
			.map((id) => this.getTask(id))
			.sort((a, b) => a.priority - b.priority);
		const top = children.filter(
			(t) => doubleRowOfPriority(t.priority) === 0,
		);
		const bottom = children.filter(
			(t) => doubleRowOfPriority(t.priority) === 1,
		);
		const topCount = Math.ceil(children.length / 2);
		if (top.length > topCount) {
			bottom.push(...top.splice(topCount));
		} else if (top.length < topCount) {
			top.push(...bottom.splice(children.length - topCount));
		}
		top.forEach((t, column) => (t.priority = column * 2));
		bottom.forEach((t, column) => (t.priority = column * 2 + 1));
	}

	/**
	 * Insert into one row. Shift that row only when a new priority is already
	 * taken, so taking the slot of a removed task does not move the others.
	 * The caller packs the priorities afterwards.
	 */
	private insertOnDoubleRow(
		siblingIds: TaskId[],
		ordered: TaskId[],
		insertAt: number,
	) {
		const stride = 2;
		const row = doubleRowOfPriority(insertAt);
		const wanted = ordered.map((_, idx) => insertAt + idx * stride);
		const collides = wanted.some((priority) =>
			siblingIds.some((id) => this.getTask(id).priority === priority),
		);
		if (collides) {
			for (const id of siblingIds) {
				const sibling = this.getTask(id);
				if (
					doubleRowOfPriority(sibling.priority) === row &&
					sibling.priority >= insertAt
				) {
					sibling.priority += ordered.length * stride;
				}
			}
		}
		ordered.forEach((id, idx) => {
			this.getTask(id).priority = insertAt + idx * stride;
		});
	}

	public containsBlockerPair = (blockerPair: BlockerPair) => {
		return this.blockerPairs.some(
			(p) =>
				p.blocked === blockerPair.blocked &&
				p.blocker === blockerPair.blocker,
		);
	};

	public removeBlockerPair = (blockerPair: BlockerPair) => {
		this.blockerPairs = this.blockerPairs.filter(
			(p) =>
				!(
					p.blocker === blockerPair.blocker &&
					p.blocked === blockerPair.blocked
				),
		);
	};

	public addBlockerPair = (blockerPair: BlockerPair) => {
		this.blockerPairs.push(blockerPair);
	};

	public setTaskSizeOverride(taskId: TaskId, size: Vector2) {
		this.taskSizeOverrides.set(taskId, size);
	}

	public deleteTaskSizeOverride(taskId: TaskId) {
		this.taskSizeOverrides.delete(taskId);
	}

	public getTaskSizeOverride(taskId: TaskId): Vector2 | undefined {
		return this.taskSizeOverrides.get(taskId);
	}

	public hasTaskSizeOverride(taskId: TaskId): boolean {
		return this.taskSizeOverrides.has(taskId);
	}

	public getFolderPath = (): string | undefined => {
		return this.folderPath;
	};

	public getLayout = (): LayoutChoice => {
		return this.layout;
	};

	public setLayout = (layout: LayoutChoice) => {
		this.layout = layout;
	};

	public getCompact = (): boolean => {
		return this.compact;
	};

	public setCompact = (compact: boolean) => {
		this.compact = compact;
	};

	/** The chosen line style, or the layout's default when none was chosen. */
	public getLineStyle = (): LineStyle => {
		return this.lineStyle ?? defaultLineStyle(this.layout);
	};

	public setLineStyle = (lineStyle: LineStyle) => {
		this.lineStyle = lineStyle;
	};

	public setFolderPath = (path: string | undefined) => {
		this.folderPath = path === "" ? undefined : path;
	};

	/** Comments on a task, oldest first. */
	public getComments(taskId: TaskId): TaskComment[] {
		return this.comments.filter((c) => c.taskId === taskId);
	}

	public addComment(
		taskId: TaskId,
		author: string,
		text: string,
		now?: Date,
	): TaskComment {
		const comment = createComment(this.comments, taskId, author, text, now);
		this.comments.push(comment);
		return comment;
	}

	public editComment(id: string, text: string) {
		const comment = this.comments.find((c) => c.id === id);
		if (comment) {
			comment.text = text;
		}
	}

	public setCommentResolved(id: string, resolved: boolean) {
		const comment = this.comments.find((c) => c.id === id);
		if (comment) {
			comment.resolved = resolved;
		}
	}

	public deleteComment(id: string) {
		const idx = this.comments.findIndex((c) => c.id === id);
		if (idx !== -1) {
			this.comments.splice(idx, 1);
		}
	}
}
