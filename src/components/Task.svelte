<script lang="ts">
	import {Context} from "../Context.svelte.js";
	import {classStringFromStatusCode} from "../types";
	import TaskText from "./TaskText.svelte";
	import AddTaskButton from "./AddTaskButton.svelte";
	import HideBranchButton from "./HideBranchButton.svelte";
	import {NoTaskId, RootTaskId} from "../NodePositionsCalculator";
	import {KeyRound, LockKeyhole, MessageSquare} from "lucide-svelte";
	import {Menu} from "obsidian";
	import {MouseDown} from "../types";
	import {onMount} from "svelte";

	const {
		taskId,
		context,
		coords
	}: {
		taskId: number,
		context: Context,
		coords: {x: number, y: number}
	} = $props();
	
	let self = $state<HTMLElement | undefined>(undefined);
	let viewport = $state<HTMLElement | undefined>(undefined);

	onMount(() => {
		viewport = self?.closest(".viewport") as HTMLElement | undefined;
		return () => {
			viewport?.focus();
		};
	});

	let taskData = $derived(context.versionedData.getTask(taskId));
	// let coords = $derived(context.getTaskPosition(taskId));
	let isHovered = $state(false);
	let isBlockerHighlighted = $derived(
		context.isBlockerHighlighted(taskId) || (
			isHovered
			&& (
				context.isValidBlockerTarget(taskId)
				|| context.isValidBlockedTarget(taskId)
			)
		)
	);
	let isUnselected = $derived(!isBlockerHighlighted && (
		context.isAncestorOfHidden(taskId)
		|| (context.isReparentingOn() && !context.isValidReparentingTarget(taskId))
		|| (context.chosenBlockedId !== NoTaskId && context.chosenBlockedId !== taskId)
		|| (context.chosenBlockerId !== NoTaskId && context.chosenBlockerId !== taskId)
	));
	// derived here is a must
	let isSelected = $derived(context.isSelected(taskId));
	let comments = $derived(context.versionedData.getComments(taskId));
	let openCommentCount = $derived(comments.filter(c => !c.resolved).length);

	function openContextMenu(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		const menu = new Menu();
		menu.addItem((item) => item
			.setTitle("Comment")
			.setIcon("message-square-plus")
			.onClick(() => context.openComments(taskId)));
		if (comments.length > 0) {
			menu.addItem((item) => item
				.setTitle(`View comments (${comments.length})`)
				.setIcon("messages-square")
				.onClick(() => context.openComments(taskId)));
		}
		menu.addSeparator();
		menu.addItem((item) => item
			.setTitle("Copy")
			.setIcon("copy")
			.onClick(() => context.copyTask(taskId)));
		if (taskId !== RootTaskId) {
			menu.addItem((item) => item
				.setTitle("Cut")
				.setIcon("scissors")
				.onClick(() => context.copyTask(taskId, true)));
		}
		menu.addItem((item) => item
			.setTitle("Paste as subtask")
			.setIcon("clipboard-paste")
			.onClick(() => void context.pasteInto(taskId)));
		menu.showAtMouseEvent(event);
	}

	function finishEditing() {
		const selection = window.getSelection();
		if (selection) {
			selection.removeAllRanges()
		}
		// const input = (document.getElementById('titleInput') as HTMLInputElement);
		// input.selectionStart = 0;
		// input.selectionEnd = 1;
		// input.disabled = true;
	}

	function onPointerUp(event: PointerEvent) {
		console.debug(`Task clicked ${taskId}`);
		if (event.button === MouseDown.RIGHT) {
			// The context menu handles right-clicks.
			event.stopPropagation();
			return;
		}
		if (context.taskDraggingManager.isDragging) {
			return;
		}
		if (context.chosenBlockedId !== NoTaskId) {
			console.debug('Task click add blocker branch');
			if ( context.isValidBlockerTarget(taskId)){
				const blockerPair = {blocked: context.chosenBlockedId, blocker: taskId};
				if (context.versionedData.containsBlockerPair(blockerPair)) {
					context.versionedData.removeBlockerPair(blockerPair);
				} else {
					context.versionedData.addBlockerPair(blockerPair);
				}
				context.save();
			}
		}
		else if (context.chosenBlockerId !== NoTaskId) {
			console.debug('Task click add blocked branch');
			if (context.isValidBlockedTarget(taskId)) {
				const blockerPair = {blocked: taskId, blocker: context.chosenBlockerId};
				if (context.versionedData.containsBlockerPair(blockerPair)) {
					context.versionedData.removeBlockerPair(blockerPair);
				} else {
					context.versionedData.addBlockerPair(blockerPair);
				}
				context.save();
			}
		}
		else if (context.isReparentingOn()) {
			if (context.isValidReparentingTarget(taskId)) {
				context.finishReparenting(taskId);
			}
		} else {
			context.pressedButtonCode = -1;
			context.setSelectedTaskId(taskData.taskId);
			// const input = (document.getElementById('titleInput') as HTMLInputElement);
			// input.disabled = false;
		}
		context.finishTaskDragging(event);
		context.updateTaskPositions();
		event.stopPropagation();
	}

	let isBlockerHighlight = $derived(
		context.isBlockerHighlighted(taskId) || (
			isHovered
			&& (
				context.isValidBlockerTarget(taskId)
				|| context.isValidBlockedTarget(taskId)
			)
		)
	);
</script>

{#if !context.isTaskHidden(taskId) && !context.versionedData.isBranchHidden(taskId)}
	{#key context.updateOnZoomCounter}
		<div
			class="task-container"
			class:editing={context.editingTaskId === taskId}
			bind:this={self}
			role="presentation"
			style="
				top: {coords.y}px;
				left: {coords.x}px;
				pointer-events={context.taskDraggingManager.isDragging ? 'none' : 'auto'}
			"
		>
			<div
				class={`task ${classStringFromStatusCode(taskData.status)}`}
				class:no-pan={true}
				class:hovered={
					(isHovered || isSelected)
					&& !(context.isReparentingOn() && !context.isValidReparentingTarget(taskId))
					&& !(context.chosenBlockerId !== NoTaskId && !context.isValidBlockedTarget(taskId))
					&& !(context.chosenBlockedId !== NoTaskId && !context.isValidBlockerTarget(taskId))
				}
				class:unselect={isUnselected}
				class:blocker-highlight={isBlockerHighlight}
				class:nest-target={context.nestTargetId === taskId}
				onpointerenter={() => isHovered = true}
				onpointerleave={() => isHovered = false}
				onpointerdown={(e: PointerEvent) => {
					if (e.button !== MouseDown.RIGHT && context.canStartTaskDragging(taskId)) {
						context.startTaskDragging(e, taskId);
					}
					e.stopPropagation();
				}}
				onpointerup={onPointerUp}
				oncontextmenu={openContextMenu}
				onblur={() => finishEditing()}
				role="presentation"
				tabindex="-1"
			>
				<TaskText {taskId} {isUnselected} {context}/>
			{#if !context.taskDraggingManager.isDragging 
				 && !context.isReparentingOn()
				 && !(context.chosenBlockedId !== NoTaskId)
				 && !(context.chosenBlockerId !== NoTaskId)}
				<AddTaskButton {context} {taskId} />
			{/if}
			</div>
			{#if (context.versionedData.getChildren(taskId).length > 0)
				 && !context.isReparentingOn()
				 && !(context.chosenBlockedId !== NoTaskId)
				 && !(context.chosenBlockerId !== NoTaskId)}
				<HideBranchButton {context} {taskId} />
			{/if}
			{#if context.versionedData.isTaskBlocking(taskId)}
				<div
					class="icon-container"
					style="top: 4px;"
				>
					<KeyRound
						onpointerenter={() => context.hoveredBlockerId = taskId}
						onpointerleave={() => context.hoveredBlockerId = NoTaskId}
						class={
							classStringFromStatusCode(taskData.status)
							+ (isBlockerHighlight ? ' blocker-highlight' : '')
							+ (isUnselected ? ' unselect' : '')
						}
						style="transform: rotate(-90deg) scale(-1, 1);"
					/>
				</div>
			{/if}
			{#if context.versionedData.isTaskBlocked(taskId)}
				<div
					class="icon-container"
					style="top: 40px;"
				>
					<LockKeyhole
						onpointerenter={() => context.hoveredBlockedId = taskId}
						onpointerleave={() => context.hoveredBlockedId = NoTaskId}
						class={
							classStringFromStatusCode(taskData.status)
							+ (isBlockerHighlight ? ' blocker-highlight' : '')
							+ (isUnselected ? ' unselect' : '')
						}
					/>
				</div>
			{/if}
			{#if comments.length > 0}
				<button
					class="comment-badge"
					class:all-resolved={openCommentCount === 0}
					style="left: {context.getTaskSize(taskId).x - 52}px;"
					aria-label={openCommentCount === 0 ? "All comments resolved" : `${openCommentCount} open comments`}
					onpointerdown={(e) => e.stopPropagation()}
					onpointerup={(e) => { e.stopPropagation(); context.openComments(taskId); }}
				>
					{#if openCommentCount === 0}
						<MessageSquare size={14}/>
						<span>✓</span>
					{:else}
						<MessageSquare size={14}/>
						<span>{openCommentCount}</span>
					{/if}
				</button>
			{/if}
		</div>
	{/key}
{/if}

<style>
	.task-container {
		z-index: 3; /* over lines*/
		position: absolute;
	}
	.task-container.editing {
		z-index: 4; /* raise the task being renamed above its siblings */
	}
	.task {
		/*background: #111;*/
		/*background-color: #1E1E1E;*/
		/*background: #0f0f0fff;*/
		border-style: solid;
		border-width: 2px;
		/*border-color: #7e7e7e;*/
		border-radius: 20px;
		/*padding: 35px;*/
		text-align: center;
		color: var(--tm-text);
		font-size: 20px;
		font-family: var(--font-text);
		line-height: 1.5;
		width: 280px;
		height: auto;
		min-height: 80px;
		padding: 10px 0;
		display: flex;
		justify-content: center;
		align-items: center;
		position: absolute;
		transition: background-color 0.3s, border-color 0.3s;
		transform: translateZ(0);
		will-change: transform;
		cursor: pointer;
	}
	.task.hovered {
		width: 284px;
		min-height: 84px;
		border-width: 4px;
		transform: translate3d(-2px,-2px,0);
	}
	.task.draft {
		border-color: var(--tm-draft-border);
		background-color: var(--tm-draft-bg);
	}
	.task.ready {
		border-color: var(--tm-ready-border);
		background-color: var(--tm-ready-bg);
	}
	.task.ready.unselect {
		border-color: color-mix(in srgb, var(--tm-ready-icon) 100%, var(--tm-dim-target) 50%);
		background-color: color-mix(in srgb, var(--tm-ready-bg) 100%, var(--tm-dim-target) 50%);
	}
	.task.in-progress {
		border-color: var(--tm-in-progress-border);
		background-color: var(--tm-in-progress-bg);
	}
	.task.in-progress.unselect {
		border-color: color-mix(in srgb, var(--tm-in-progress-icon) 100%, var(--tm-dim-target) 50%);
		background-color: color-mix(in srgb, var(--tm-in-progress-bg) 100%, var(--tm-dim-target) 50%);
	}
	.task.done {
		border-color: var(--tm-done-border);
		background-color: var(--tm-done-bg);
	}
	.task.done.unselect {
		border-color: color-mix(in srgb, var(--tm-done-icon) 100%, var(--tm-dim-target) 50%);
		background-color: color-mix(in srgb, var(--tm-done-bg) 100%, var(--tm-dim-target) 50%);
	}
	/* The task a dragged task will become a child of when dropped. */
	.task.nest-target {
		outline: 3px dashed var(--tm-icon-active);
		outline-offset: 6px;
	}
	.task.blocker-highlight {
		--tm-blocker-stripe: color-mix(in srgb, var(--tm-blocker-border) 10%, transparent);
		border-color: var(--tm-blocker-border);
		background-color: var(--tm-blocker-bg);
		background-image: repeating-linear-gradient(
			-75deg,
			transparent,
			transparent 20px,
			var(--tm-blocker-stripe) 20px,
			var(--tm-blocker-stripe) 22px
		);
	}
	.comment-badge {
		position: absolute;
		top: -12px;
		z-index: 1;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		height: 24px;
		min-width: 32px;
		padding: 0 8px;
		border-radius: 12px;
		border: 1px solid var(--tm-connection);
		background: var(--tm-canvas-bg);
		color: var(--tm-text);
		font-size: 12px;
		font-weight: 600;
		box-shadow: none;
		cursor: pointer;
		pointer-events: auto;
	}
	.comment-badge:hover {
		border-color: var(--tm-blocker-border);
	}
	.comment-badge.all-resolved {
		opacity: 0.55;
	}
	.icon-container {
		width: 36px;
		height: 36px;
		left: 8px;
		position: absolute;
		justify-content: center;
		align-items: center;
		display: inline-flex;
		pointer-events: auto;

		:global(svg.draft) {
			stroke: var(--tm-draft-icon);
		}
		:global(svg.draft.unselect) {
			stroke: color-mix(in srgb, var(--tm-draft-icon) 100%, var(--tm-dim-target) 50%);
		}
		:global(svg.ready) {
			stroke: var(--tm-ready-icon);
		}
		:global(svg.ready.unselect) {
			stroke: color-mix(in srgb, var(--tm-ready-icon) 100%, var(--tm-dim-target) 50%);
		}
		:global(svg.in-progress) {
			stroke: var(--tm-in-progress-icon);
		}
		:global(svg.in-progress.unselect) {
			stroke: color-mix(in srgb, var(--tm-in-progress-icon) 100%, var(--tm-dim-target) 50%);
		}
		:global(svg.done) {
			stroke: var(--tm-done-icon);
		}
		:global(svg.done.unselect) {
			stroke: color-mix(in srgb, var(--tm-done-icon) 100%, var(--tm-dim-target) 50%);
		}
		:global(svg.blocker-highlight) {
			stroke: var(--tm-blocker-icon);
		}
	}
</style>
