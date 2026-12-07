import TaskmapPlugin from "./main";
import {
	type BlockerPair,
	isVerticalLayout,
	LayoutChoice,
	MouseDown,
	StatusCode,
	type TaskId,
	type Vector2,
} from "./types";
import { Spring } from "svelte/motion";
import {
	type App,
	MarkdownView,
	Notice,
	TFile,
	type WorkspaceLeaf,
} from "obsidian";
import { TASKMAP_VIEW_TYPE, TaskmapView } from "./TaskmapView";
import {
	type NodePositionsCalculator,
	NoTaskId,
	ParentToChildHorizontalGap,
	ParentToChildVerticalGap,
	RootTaskId,
	V2,
} from "./NodePositionsCalculator";
import { DraggingManager } from "./DraggingManager.svelte";
import {
	delink,
	LinkManager,
	taskNameFromFile,
	taskPathFromFile,
} from "./LinkManager";
import { HistoryManager } from "./data/HistoryManager.svelte";
import type { ProjectData } from "./data/ProjectData.svelte.js";
import { VersionedData } from "./data/VersionedData";
import { innerHeight, innerWidth } from "svelte/reactivity/window";
import { TASK_SIZE } from "./Constants";
import {
	insertPriority,
	nestTarget,
	type NestCandidate,
	placeInLine,
} from "./dragOrder";
import {
	countNodes,
	outlineText,
	parseOutline,
	snapshotBranch,
} from "./data/taskClipboard";
import { CommentsModal } from "./CommentsModal";
import { nextLayout, otherLineStyle } from "./layoutOptions";

const DEFAULT_TOOLBAR_STATUS = StatusCode.DRAFT;

export class Context {
	app: App;
	plugin: TaskmapPlugin;
	nodePositionsCalculator: NodePositionsCalculator;
	linkManager: LinkManager;
	pressedButtonCode = $state(-1);
	editingTaskId = $state(NoTaskId);
	draggedTaskId = $state(NoTaskId);
	/** Task the dragged task becomes a child of if dropped now. */
	nestTargetId = $state(NoTaskId);
	selectedTaskId = $state(NoTaskId);
	focusedTaskId = $state(RootTaskId);
	chosenBlockerId = $state(NoTaskId);
	chosenBlockedId = $state(NoTaskId);
	hoveredBlockerId = $state(NoTaskId);
	hoveredBlockedId = $state(NoTaskId);
	toolbarStatus = $state(DEFAULT_TOOLBAR_STATUS);
	reparentingTaskId = $state(NoTaskId);
	versionedData = $state(null! as VersionedData);
	positions: Map<TaskId, Vector2>;
	/** Animated position of each task that has been laid out. */
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- each Spring is reactive; the map itself needn't be
	readonly taskPositions = new Map<TaskId, Spring<Vector2>>();
	taskDraggingManager = new DraggingManager([MouseDown.LEFT]);
	/** Centres of the dragged task's siblings at drag start, when they're on a grid. */
	private dragSlots: Array<{ priority: number; centre: Vector2 }> | null =
		null;
	// svg elements are pixelated zooming from scale < 1 to scale > 1, so we force a redraw manually
	updateOnZoomCounter = $state(0);
	scale = $state(1);
	/** Installed by the open map. One step matches the keyboard zoom step. */
	zoomByStep: (direction: 1 | -1) => void = () => {};
	/** Installed by the open map. Returns the scale to 100%. */
	resetZoom: () => void = () => {};

	// parameters for animating task movement
	private springOptions = { stiffness: 0.07, damping: 0.7 };

	constructor(
		app: App,
		plugin: TaskmapPlugin,
		projectData: VersionedData,
		nodePositionsCalculator: NodePositionsCalculator,
	) {
		this.plugin = plugin;
		this.nodePositionsCalculator = nodePositionsCalculator;
		this.app = app;
		this.versionedData = projectData;
		this.linkManager = new LinkManager(app);
		this.updateTaskPositions();
	}

	/**
	 * Replaces project data from disk (e.g. after an external update) without remounting the view,
	 * so pan/zoom and the scene stay intact.
	 */
	public reloadFromDisk(projectData: ProjectData): void {
		this.versionedData = new VersionedData(
			projectData,
			new HistoryManager(),
		);
		this.taskDraggingManager.reset();
		this.draggedTaskId = NoTaskId;
		this.dragSlots = null;
		this.reparentingTaskId = NoTaskId;
		this.chosenBlockerId = NoTaskId;
		this.chosenBlockedId = NoTaskId;
		this.hoveredBlockerId = NoTaskId;
		this.hoveredBlockedId = NoTaskId;
		this.pressedButtonCode = -1;

		for (const taskId of projectData.taskSizeOverrides.keys()) {
			const size = projectData.taskSizeOverrides.get(taskId);
			if (size) {
				this.versionedData.setTaskSizeOverride(taskId, size);
			}
		}
		const sel = this.versionedData.getTaskOption(this.selectedTaskId);
		if (sel === undefined || sel.deleted) {
			this.selectedTaskId = NoTaskId;
			this.toolbarStatus = DEFAULT_TOOLBAR_STATUS;
		} else {
			this.toolbarStatus = sel.status;
		}

		const focused = this.versionedData.getTaskOption(this.focusedTaskId);
		if (focused === undefined || focused.deleted) {
			this.focusedTaskId = RootTaskId;
		}

		const editing = this.versionedData.getTaskOption(this.editingTaskId);
		if (editing === undefined || editing.deleted) {
			this.editingTaskId = NoTaskId;
		}

		this.taskPositions.clear();
		this.updateTaskPositions();
		this.incrementUpdateOnZoomCounter();
	}

	public isBlockerHighlighted = (taskId: TaskId) => {
		if (this.versionedData.getTask(taskId).status === StatusCode.DONE) {
			return false;
		}
		if (this.chosenBlockedId !== NoTaskId) {
			return (
				this.chosenBlockedId === taskId ||
				this.versionedData.containsBlockerPair({
					blocked: this.chosenBlockedId,
					blocker: taskId,
				})
			);
		} else if (this.chosenBlockerId !== NoTaskId) {
			return (
				this.chosenBlockerId === taskId ||
				this.versionedData.containsBlockerPair({
					blocked: taskId,
					blocker: this.chosenBlockerId,
				})
			);
		} else if (this.hoveredBlockedId !== NoTaskId) {
			return (
				this.hoveredBlockedId === taskId ||
				this.versionedData.containsBlockerPair({
					blocked: this.hoveredBlockedId,
					blocker: taskId,
				})
			);
		} else if (this.hoveredBlockerId !== NoTaskId) {
			return (
				this.hoveredBlockerId === taskId ||
				this.versionedData.containsBlockerPair({
					blocked: taskId,
					blocker: this.hoveredBlockerId,
				})
			);
		} else {
			return false;
		}
	};

	public canStartTaskDragging = (taskId: TaskId) => {
		return this.editingTaskId == NoTaskId && taskId != RootTaskId;
	};

	public startTaskDragging = (e: PointerEvent, taskId: TaskId) => {
		this.draggedTaskId = taskId;
		this.taskDraggingManager.onPointerDown(e);
		this.dragSlots = this.gridDragSlots(taskId);
	};

	/**
	 * The slots stay fixed for the whole drag. Reordering resizes rows and
	 * columns, so slots taken from the live layout could move under the pointer
	 * and trigger a reorder on every pointer move.
	 */
	private gridDragSlots(taskId: TaskId) {
		const parentId = this.versionedData.getTask(taskId).parentId;
		if (
			parentId !== RootTaskId ||
			this.versionedData.getLayout() !== LayoutChoice.DoubleRow
		) {
			return null;
		}
		return this.versionedData
			.getChildren(parentId)
			.filter((id) => this.positions.has(id))
			.map((id) => ({
				priority: this.versionedData.getTask(id).priority,
				centre: this.taskCentre(this.positions.get(id)!, id),
			}));
	}

	private taskCentre(position: Vector2, taskId: TaskId): Vector2 {
		return V2.add(position, V2.mult(this.getTaskSize(taskId), 0.5));
	}

	public finishTaskDragging = (e: PointerEvent, updatePositions = false) => {
		const nested = this.dropIntoNestTarget();
		this.dragSlots = null;
		this.draggedTaskId = NoTaskId;
		this.taskDraggingManager.onPointerUp();
		if (updatePositions || nested) {
			this.updateTaskPositions();
		}
	};

	/** Drops the dragged task under the highlighted task. Returns whether it moved. */
	private dropIntoNestTarget(): boolean {
		const targetId = this.nestTargetId;
		this.nestTargetId = NoTaskId;
		const draggedId = this.draggedTaskId;
		if (
			targetId === NoTaskId ||
			draggedId === NoTaskId ||
			!this.taskDraggingManager.isDragging
		) {
			return false;
		}
		const tween = this.taskPositions.get(draggedId);
		if (tween === undefined) {
			return false;
		}
		const dragged = {
			position: tween.target,
			size: this.getTaskSize(draggedId),
		};
		const siblings = this.versionedData
			.getChildren(targetId)
			.filter((id) => id !== draggedId && this.positions.has(id))
			.map((id) => ({
				position: this.positions.get(id)!,
				size: this.getTaskSize(id),
				priority: this.versionedData.getTask(id).priority,
			}));
		// A double-row root places children on a grid, so position alone can't pick a slot.
		const gridParent =
			targetId === RootTaskId &&
			this.versionedData.getLayout() === LayoutChoice.DoubleRow;
		this.versionedData.changeParent(
			draggedId,
			targetId,
			gridParent
				? undefined
				: insertPriority(dragged, siblings, this.isVertical()),
		);
		this.save();
		return true;
	}

	/** Clears the nest highlight without moving anything, e.g. on Escape. */
	public cancelNesting() {
		this.nestTargetId = NoTaskId;
	}

	private isVertical() {
		return isVerticalLayout(this.versionedData.getLayout());
	}

	/**
	 * Any visible task except the dragged branch and its current parent. Under
	 * the current parent, the drag reorders siblings instead.
	 */
	private findNestTarget(): TaskId {
		const draggedId = this.draggedTaskId;
		const tween = this.taskPositions.get(draggedId);
		if (!this.taskDraggingManager.isDragging || tween === undefined) {
			return NoTaskId;
		}
		const excluded: TaskId[] = [
			draggedId,
			...this.versionedData.getDescendantIds(draggedId),
			this.versionedData.getTask(draggedId).parentId,
		];
		const box = (id: TaskId) => ({
			position: this.positions.get(id)!,
			size: this.getTaskSize(id),
		});
		const visible = (id: TaskId) =>
			id !== NoTaskId &&
			this.positions.has(id) &&
			!this.versionedData.isBranchHidden(id);
		const candidates: NestCandidate[] = [...this.positions.keys()]
			.filter((id) => visible(id) && !excluded.includes(id))
			.map((id) => ({
				id,
				...box(id),
				children: this.versionedData
					.getChildren(id)
					.filter((child) => child !== draggedId && visible(child))
					.map(box),
			}));
		const vertical = this.isVertical();
		return (
			nestTarget(
				{ position: tween.target, size: this.getTaskSize(draggedId) },
				candidates,
				vertical,
				vertical ? ParentToChildVerticalGap : ParentToChildHorizontalGap,
				this.nestTargetId,
			) ?? NoTaskId
		);
	}

	public setScale(scale: number) {
		this.scale = scale;
	}

	public incrementUpdateOnZoomCounter(): void {
		this.updateOnZoomCounter += 1;
	}

	public isValidBlockerTarget(taskId: TaskId) {
		if (taskId === NoTaskId || this.chosenBlockedId === NoTaskId) {
			return false;
		}
		if (this.versionedData.getTask(taskId).status == StatusCode.DONE) {
			return false;
		}
		return this.isValidBlockerPairTarget({
			blocker: taskId,
			blocked: this.chosenBlockedId,
		});
	}

	public isValidBlockedTarget(taskId: TaskId) {
		if (taskId === NoTaskId || this.chosenBlockerId === NoTaskId) {
			return false;
		}
		if (this.versionedData.getTask(taskId).status == StatusCode.DONE) {
			return false;
		}
		return this.isValidBlockerPairTarget({
			blocker: this.chosenBlockerId,
			blocked: taskId,
		});
	}

	private isValidBlockerPairTarget(blockerPair: BlockerPair) {
		return !(
			blockerPair.blocked === blockerPair.blocker ||
			this.versionedData.isAncestorOf(
				blockerPair.blocked,
				blockerPair.blocker,
			) ||
			this.versionedData.isDescendantOf(
				blockerPair.blocked,
				blockerPair.blocker,
			)
		);
	}

	public isReparentingOn() {
		return this.reparentingTaskId != NoTaskId;
	}

	public startReparenting(taskId: TaskId) {
		this.reparentingTaskId = taskId;
	}

	public cancelReparenting() {
		this.reparentingTaskId = NoTaskId;
	}

	public isValidReparentingTarget(candidate: TaskId) {
		if (this.reparentingTaskId == NoTaskId) {
			throw new Error("Incorrect state: reparentingTaskId expected");
		}
		const task = this.versionedData.getTask(this.reparentingTaskId);
		return (
			candidate != this.reparentingTaskId &&
			candidate != task.parentId &&
			!this.versionedData
				.getDescendantIds(this.reparentingTaskId)
				.includes(candidate)
		);
	}

	public finishReparenting(newParentId: TaskId) {
		this.pressedButtonCode = -1;
		if (this.reparentingTaskId == NoTaskId) {
			throw new Error("Incorrect state: reparentingTaskId expected");
		}
		this.versionedData.changeParent(this.reparentingTaskId, newParentId);
		this.updateTaskPositions();
		this.cancelReparenting();
		this.selectedTaskId = NoTaskId;
	}

	public changeFocusedTask(taskId: TaskId): void {
		if (this.focusedTaskId == taskId) {
			this.focusedTaskId = RootTaskId;
		} else {
			this.focusedTaskId = taskId;
		}
		this.updateTaskPositions();
	}

	public isAncestorOfHidden(taskId: TaskId): boolean {
		return this.versionedData
			.getAncestorIds(this.focusedTaskId)
			.includes(taskId);
	}

	public setTaskHeightOverride(taskId: TaskId, heightPx: number) {
		if (this.versionedData.getTaskSizeOverride(taskId)?.y === heightPx) {
			return;
		}
		this.versionedData.setTaskSizeOverride(taskId, {
			x: TASK_SIZE.width,
			y: heightPx,
		});
		this.updateTaskPositions();
		this.save();
	}

	/** Switches to the next layout and saves it to the map file. */
	public cycleLayout() {
		this.setLayout(nextLayout(this.versionedData.getLayout()));
	}

	/** Swaps right-angle and curved links and saves the choice to the map file. */
	public toggleLineStyle() {
		this.versionedData.setLineStyle(
			otherLineStyle(this.versionedData.getLineStyle()),
		);
		this.save();
	}

	public hasTaskHeightOverride(taskId: TaskId) {
		return this.versionedData.hasTaskSizeOverride(taskId);
	}

	public clearTaskHeightOverride(taskId: TaskId) {
		if (this.versionedData.hasTaskSizeOverride(taskId)) {
			this.versionedData.clearTaskSizeOverride(taskId);
			this.updateTaskPositions();
			this.save();
		}
	}

	public getTaskSize(taskId: TaskId) {
		return (
			this.versionedData.getTaskSizeOverride(taskId) ?? {
				x: TASK_SIZE.width,
				y: TASK_SIZE.height,
			}
		);
	}

	public updateTaskPositions(draggingOnly = false) {
		if (!draggingOnly) {
			const layout = this.versionedData.getLayout();
			this.nodePositionsCalculator.Layout = layout;
			this.nodePositionsCalculator.Compact =
				this.versionedData.getCompact();
			this.nodePositionsCalculator.FocusedTaskId = this.focusedTaskId;
			const newPositions =
				this.nodePositionsCalculator.CalculatePositionsInGlobalFrame(
					this.versionedData
						.getTasks()
						.filter((t) => !this.isTaskHidden(t.taskId)),
					this.rootPosition(layout),
					this.versionedData.getTaskSizeOverrides(),
				);

			if (this.taskDraggingManager.isDragging) {
				[
					this.draggedTaskId,
					...this.versionedData.getDescendantIds(this.draggedTaskId),
				].forEach((t) => {
					const v = this.positions.get(t);
					if (v !== undefined) {
						newPositions.set(t, v);
					}
				});
			}
			this.positions = newPositions;
			for (const taskId of this.taskPositions.keys()) {
				if (this.versionedData.getTaskOption(taskId)?.deleted) {
					this.taskPositions.delete(taskId);
				}
			}
			this.positions.forEach((newPos, taskId) => {
				if (taskId === NoTaskId) {
					return;
				}
				const tween = this.taskPositions.get(taskId);
				if (tween === undefined) {
					this.taskPositions.set(
						taskId,
						new Spring(newPos, this.springOptions),
					);
					return;
				}
				tween.stiffness = this.springOptions.stiffness;
				tween.damping = this.springOptions.damping;
				tween.target = newPos;
			});
		}

		// dragging
		if (this.draggedTaskId !== NoTaskId) {
			const draggingDelta = V2.mult(
				{
					x: this.taskDraggingManager.deltaX,
					y: this.taskDraggingManager.deltaY,
				},
				1 / this.scale,
			);
			this.versionedData
				.getDescendantIds(this.draggedTaskId)
				.forEach((taskId) => {
					const tween = this.taskPositions.get(taskId);
					const position = this.positions.get(taskId);
					if (tween !== undefined && position !== undefined) {
						tween.stiffness = 1;
						tween.damping = 1;
						void tween.set(V2.add(position, draggingDelta));
					}
				});
			// While a nest target is highlighted, siblings hold still.
			this.nestTargetId = this.findNestTarget();
			if (this.nestTargetId !== NoTaskId) {
				return;
			}
			const updated = this.updateDraggedTaskPriority();
			if (updated) {
				this.updateTaskPositions();
				this.save();
			}
		}
	}

	private updateDraggedTaskPriority() {
		// If task positions are different from priorities, change priorities and recalculate order
		const newPriority =
			this.dragSlots === null
				? this.draggedTaskPriorityInColumn()
				: this.draggedTaskPriorityOnGrid(this.dragSlots);
		const oldPriority = this.versionedData.getTask(
			this.draggedTaskId,
		).priority;
		if (newPriority != oldPriority) {
			this.versionedData.setPriority(this.draggedTaskId, newPriority);
			return true;
		}
		return false;
	}

	/** The root sits mid-left in a rightward layout and top-centre in top down. */
	private rootPosition(layout: LayoutChoice): Vector2 {
		if (isVerticalLayout(layout)) {
			return {
				x: (innerWidth.current ?? 0) / 2 - TASK_SIZE.width / 2,
				y: TASK_SIZE.height,
			};
		}
		return {
			x: 0,
			y: (innerHeight.current ?? 0) / 2 - TASK_SIZE.height,
		};
	}

	/** Place among the siblings in reading order. */
	private draggedTaskPriorityInColumn() {
		const draggedParentId = this.versionedData.getTask(
			this.draggedTaskId,
		).parentId;
		const siblings = this.versionedData
			.getChildren(draggedParentId)
			.filter((taskId) => this.taskPositions.has(taskId))
			.map((id) => ({
				id,
				position: this.taskPositions.get(id)!.target,
			}));
		return placeInLine(
			siblings,
			this.draggedTaskId,
			isVerticalLayout(this.versionedData.getLayout()),
		);
	}

	/** Priority of the drag-start slot nearest to the dragged task's centre. */
	private draggedTaskPriorityOnGrid(
		slots: Array<{ priority: number; centre: Vector2 }>,
	) {
		const centre = this.taskCentre(
			this.taskPositions.get(this.draggedTaskId)!.target,
			this.draggedTaskId,
		);
		const distance = (slot: { centre: Vector2 }) =>
			Math.hypot(slot.centre.x - centre.x, slot.centre.y - centre.y);
		return slots.reduce((best, slot) =>
			distance(slot) < distance(best) ? slot : best,
		).priority;
	}

	public isSelected(taskId: number) {
		return this.selectedTaskId == taskId;
	}

	public openComments(taskId: TaskId) {
		new CommentsModal(this, taskId).open();
	}

	/**
	 * Copies a task and its subtasks, and writes them to the system clipboard
	 * as a Markdown outline. Cut also removes the branch (undoable).
	 */
	public copyTask(taskId: TaskId, cut = false) {
		if (cut && taskId === RootTaskId) {
			new Notice("The root task can't be cut. Copy it instead.");
			return;
		}
		const nodes = [
			snapshotBranch(
				this.versionedData.getTask,
				(id) => this.versionedData.getChildren(id),
				taskId,
			),
		];
		const text = outlineText(nodes);
		this.plugin.taskClipboard = { nodes, text };
		void navigator.clipboard?.writeText(text).catch(() => {});
		const count = countNodes(nodes);
		const tasks = count === 1 ? "1 task" : `${count} tasks`;
		if (cut) {
			this.removeTaskBranch(taskId);
		}
		new Notice(`${cut ? "Cut" : "Copied"} ${tasks}`);
	}

	/**
	 * Pastes as the last subtasks of parentId. Text copied elsewhere since the
	 * last copy in a map is pasted as an outline, one task per line.
	 */
	public async pasteInto(parentId: TaskId) {
		let nodes = this.plugin.taskClipboard?.nodes ?? [];
		let systemText = "";
		try {
			systemText = (await navigator.clipboard?.readText()) ?? "";
		} catch {
			// Clipboard access can be refused; fall back to the last copy in a map.
		}
		if (
			systemText.trim() !== "" &&
			systemText !== this.plugin.taskClipboard?.text
		) {
			nodes = parseOutline(systemText);
		}
		if (nodes.length === 0) {
			return;
		}
		const firstId = this.versionedData.pasteBranches(parentId, nodes);
		this.updateTaskPositions();
		this.save();
		this.setSelectedTaskId(firstId);
	}

	/** Switches the map's layout and saves it to the map file. */
	public setLayout(layout: LayoutChoice) {
		if (this.versionedData.getLayout() === layout) {
			return;
		}
		this.versionedData.setLayout(layout);
		this.updateTaskPositions();
		this.save();
	}

	public setSelectedTaskId(taskId: number) {
		this.selectedTaskId = taskId;
		if (taskId != -1) {
			this.toolbarStatus = this.versionedData.getTask(taskId).status;
		}
	}

	public save() {
		// Cannot have reference to the view, so save all opened views
		this.app.workspace
			.getLeavesOfType(TASKMAP_VIEW_TYPE)
			.map((leaf) => leaf.view)
			.forEach((view) => {
				if (view instanceof TaskmapView) {
					view.debouncedSave();
				}
			});
	}

	public addTask(parentId: TaskId): void {
		this.versionedData.addTask(parentId);
		this.save();
		this.updateTaskPositions();
	}

	public removeTaskSingle(id: number) {
		this.setSelectedTaskId(-1);
		this.versionedData.removeTaskSingle(id);
		this.updateTaskPositions();
		this.save();
	}

	public removeTaskBranch(id: number) {
		this.setSelectedTaskId(-1);
		this.versionedData.removeTaskBranch(id);
		// this.taskPositions = this.taskPositions.filter((t) => t.taskId !== id);
		this.updateTaskPositions();
		this.save();
	}

	public changeStatus(status: StatusCode) {
		console.debug(
			`changeStatus from ${this.toolbarStatus} to ${status} for task ${this.selectedTaskId}`,
		);
		this.versionedData.setStatus(this.selectedTaskId, status);
		this.toolbarStatus = status;
		this.save();
	}

	public getCurrentTaskPosition(taskId: number) {
		return this.taskPositions.get(taskId)!.current;
	}

	/**
	 * Checks ancestor lists, which are as long as the tree is deep, rather than
	 * the focused task's descendants, which can be every task.
	 */
	public isTaskHidden(taskId: TaskId): boolean {
		const task = this.versionedData.getTask(taskId);
		const ancestorIds = this.versionedData.getAncestorIds(taskId);
		return (
			task.deleted ||
			ancestorIds.some((id) => this.versionedData.getTask(id).hidden) ||
			!(
				task.taskId == this.focusedTaskId ||
				ancestorIds.includes(this.focusedTaskId) ||
				this.versionedData
					.getAncestorIds(this.focusedTaskId)
					.includes(task.taskId)
			)
		);
	}

	/**
	 * Creates note named after task name if not exists already.
	 * Changes task name to a link to the node.
	 * Opens the note on the right side.
	 */
	public async createLinkedNote(taskId: TaskId, plugin: TaskmapPlugin) {
		const projectNoteFolder = this.versionedData.getFolderPath();
		const pluginNoteFolder = plugin.settings.newNoteFolder;
		const taskmapFilePath =
			plugin.app.workspace.getActiveViewOfType(TaskmapView)?.file?.path ??
			"";
		const folderPath =
			projectNoteFolder ||
			pluginNoteFolder ||
			this.app.fileManager.getNewFileParent(taskmapFilePath).path;

		const filepath = this.filePathFromTask(taskId, folderPath);

		try {
			const abstractFile = this.app.vault.getAbstractFileByPath(filepath);
			const tfile: TFile =
				abstractFile instanceof TFile
					? abstractFile
					: await this.app.vault.create(
							filepath,
							`Created by Taskmap.`,
						);
			this.versionedData.setName(
				taskId,
				taskNameFromFile(tfile),
				taskPathFromFile(tfile),
			);
			this.save();
			await this.app.workspace
				.getActiveViewOfType(TaskmapView)
				?.refreshUi();
			await this.openOrFocusNote(tfile);
		} catch (error) {
			new Notice(
				`Error creating note. It might already exist or the name is invalid. ${String(error)}`,
			);
			console.error(error);
		}
	}

	public filePathFromTask(taskId: TaskId, folder: string = "") {
		const task = this.versionedData.getTask(taskId);
		const taskName = task.name;
		// Sanitize the name for Obsidian filenames
		let sanitizedName = taskName.replace(/[\\/:*?"<>|]/g, "-");
		sanitizedName = delink(sanitizedName);
		if (folder === "" || folder === "/") {
			return `${sanitizedName}.md`;
		}
		if (!folder.endsWith("/")) {
			folder = folder + "/";
		}
		return `${folder}${sanitizedName}.md`;
	}

	/**
	 * Opens a file with "Smart Focus":
	 * 1. If file is already open anywhere -> Focus it.
	 * 2. Prefer an unpinned non-Taskmap pane.
	 * 3. If only a pinned non-Taskmap pane exists, keep pinned tab intact and open
	 *    file as a new unpinned tab in that pane.
	 * 4. Otherwise create a new leaf (split from Taskmap, tab for non-Taskmap).
	 */
	public async openOrFocusNote(file: TFile) {
		const { workspace } = this.app;
		const openAndFocusLeaf = async (leaf: WorkspaceLeaf) => {
			await leaf.openFile(file);
			workspace.setActiveLeaf(leaf, { focus: true });
		};

		// 1. Check if the file is already open in any leaf (pinned or not)
		let existingLeaf: WorkspaceLeaf | null = null;
		workspace.iterateAllLeaves((leaf) => {
			if (
				leaf.view instanceof MarkdownView &&
				leaf.view.file?.path === file.path
			) {
				existingLeaf = leaf;
			}
		});

		if (existingLeaf) {
			workspace.setActiveLeaf(existingLeaf, { focus: true });
			return;
		}

		// 2. Look for a reusable (unpinned) leaf in the root split.
		// Avoid reusing Taskmap leafs so the map stays visible side-by-side.
		const rootLeaves: WorkspaceLeaf[] = [];
		workspace.iterateRootLeaves((leaf) => {
			rootLeaves.push(leaf);
		});
		const activeTaskmapView = workspace.getActiveViewOfType(TaskmapView);
		const activeLeaf =
			rootLeaves.find((leaf) => leaf.view === activeTaskmapView) ??
			workspace.getMostRecentLeaf();

		const candidateLeaves = rootLeaves
			.reverse()
			.filter(
				(leaf) =>
					leaf !== activeLeaf && !(leaf.view instanceof TaskmapView),
			);

		let anotherUnpinnedLeaf: WorkspaceLeaf | null = null;
		let anotherPinnedLeaf: WorkspaceLeaf | null = null;
		for (const leaf of candidateLeaves) {
			if (!leaf.getViewState().pinned) {
				anotherUnpinnedLeaf = leaf;
				break;
			}
			if (anotherPinnedLeaf === null) {
				anotherPinnedLeaf = leaf;
			}
		}

		if (anotherUnpinnedLeaf) {
			await openAndFocusLeaf(anotherUnpinnedLeaf);
		} else if (anotherPinnedLeaf) {
			// Keep the pinned tab intact and open the note as a new unpinned tab
			// in the same pane.
			workspace.setActiveLeaf(anotherPinnedLeaf, { focus: false });
			const newTabInPinnedPane = workspace.getLeaf("tab");
			await openAndFocusLeaf(newTabInPinnedPane);
		} else {
			const shouldSplitFromTaskmap = activeTaskmapView !== null;
			const newLeaf = workspace.getLeaf(
				shouldSplitFromTaskmap ? "split" : "tab",
			);
			await openAndFocusLeaf(newLeaf);
		}
	}

	public serializeForDebugging() {
		return JSON.stringify({
			pressedButtonIndex: this.pressedButtonCode,
			selectedTaskId: this.selectedTaskId,
			toolbarStatus: this.toolbarStatus,
			projectData: this.versionedData,
		});
	}
}
