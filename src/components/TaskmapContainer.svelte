<script lang="ts">
	import {onDestroy, onMount, tick} from "svelte";
	import {Tween} from "svelte/motion";
	import {cubicOut} from "svelte/easing";
	import {Platform} from "obsidian";
	import Toolbar from "./Toolbar.svelte";
	import Task from "./Task.svelte";
	import Panzoom, {type PanzoomObject} from '@panzoom/panzoom'
	import type {Context} from "../Context.svelte.js";
	import {MouseDown, StatusCode, type Vector2} from "../types";
	import Connection from "./Connection.svelte";
	import {NoTaskId, RootTaskId} from "../NodePositionsCalculator";
	import {DraggingManager} from "../DraggingManager.svelte";
	import {parseNumber} from "../Constants";
	import SettingsPanel from "./SettingsPanel.svelte";
	import {
		clampZoomScale,
		historyKeyAction,
		clipboardKeyAction,
		isRemoveTaskKey,
		MAX_ZOOM_SCALE,
		MIN_ZOOM_SCALE,
		panDeltaFromWheel,
		scaleAfterKeyboardZoom,
		scaleAfterPinch,
		usesCommandModifier,
		wheelAction,
		wheelDeltaYOf,
		zoomKeyDirection,
	} from "../viewportInput";

	let {context}: {context: Context} = $props();
	
	let viewportEl: HTMLDivElement | null = null;
	let sceneEl: HTMLDivElement | null = null;
	let panzoom: PanzoomObject | null = null;
	let panstart: Vector2 = {x: 0, y: 0};
	let draggingManager = new DraggingManager([MouseDown.MIDDLE, MouseDown.LEFT]);

	/** Tweens the log of the scale, so each zoom step animates at the same speed. */
	const logScaleTween = new Tween(0, {duration: 200, easing: cubicOut});
	/** Bumped to start or cancel a zoom animation; frames from older animations are ignored. */
	let zoomAnimationId = 0;
	let isZoomAnimating = false;

	$effect(() => {
		const scale = Math.exp(logScaleTween.current);
		if (isZoomAnimating) {
			applyZoomAtCenter(scale);
		}
	});
	
	onMount(async () => {
		context.zoomByStep = zoomByStep;
		context.resetZoom = () => zoomToScale(1);
		if (!sceneEl) {
			throw new Error('No scene element');
		}
		if (!viewportEl) {
			throw new Error('No viewport');
		}
		
		panzoom = Panzoom(sceneEl, {
			maxScale: MAX_ZOOM_SCALE,
			minScale: MIN_ZOOM_SCALE,
			canvas: true,
			excludeClass: 'no-pan',
			cursor: 'default',
			// animate: true,
			noBind: true
		});
	});

	onDestroy(() => {
		context.zoomByStep = () => {};
		context.resetZoom = () => {};
	});

	$effect(() => {
		document.body.classList.toggle('is-dragging-task', context.taskDraggingManager.isDragging);
		return () => document.body.classList.remove('is-dragging-task');
	});

	/**
	 * Keyboard shortcuts are handled on the viewport, so it needs focus. Panning
	 * and zooming focus it too, since they don't end in a click.
	 */
	export function focusViewport() {
		if (viewportEl && !viewportEl.contains(viewportEl.doc.activeElement)) {
			viewportEl.focus({preventScroll: true});
		}
	}

	async function handleKey(e: KeyboardEvent) {
		console.debug('handleKey ', e.key);
		const zoomDirection = usesCommandModifier(e, Platform.isMacOS)
			? zoomKeyDirection(e)
			: null;
		if (zoomDirection !== null) {
			zoomByStep(zoomDirection);
			e.preventDefault();
			e.stopPropagation();
			return;
		}
		const clipboardAction = clipboardKeyAction(e, Platform.isMacOS);
		if (clipboardAction !== null) {
			e.preventDefault();
			e.stopPropagation();
			const selected = context.selectedTaskId;
			if (clipboardAction === "paste") {
				await context.pasteInto(selected !== NoTaskId ? selected : context.focusedTaskId);
			} else if (selected !== NoTaskId) {
				context.copyTask(selected, clipboardAction === "cut");
			}
			return;
		}
		if (e.key === "Escape") {
			context.cancelNesting();
			context.setSelectedTaskId(NoTaskId);
			context.cancelReparenting();
			context.chosenBlockerId = NoTaskId;
			context.chosenBlockedId = NoTaskId;
			e.stopPropagation();
			return;
		} else if (isRemoveTaskKey(e, Platform.isMacOS)) {
			if (context.selectedTaskId !== NoTaskId && context.selectedTaskId !== RootTaskId) {
				context.versionedData.removeTaskSingle(context.selectedTaskId);
				context.selectedTaskId = NoTaskId;
			}
		} else if (historyKeyAction(e, Platform.isMacOS) === "undo") {
			context.versionedData.undo();
		} else if (historyKeyAction(e, Platform.isMacOS) === "redo") {
			context.versionedData.redo();
		} else {
			return;
		}
		context.save();
		context.incrementUpdateOnZoomCounter(); // required for TaskText update
		context.updateTaskPositions();
		e.stopPropagation();
		e.preventDefault();
		await tick();
	}

	/** Animates to the scale around the viewport center. */
	function zoomToScale(scale: number) {
		if (!panzoom) {
			return;
		}
		focusViewport();
		if (!isZoomAnimating) {
			void logScaleTween.set(Math.log(panzoom.getScale()), {duration: 0});
		}
		const animationId = ++zoomAnimationId;
		isZoomAnimating = true;
		void logScaleTween.set(Math.log(clampZoomScale(scale))).then(() => {
			if (animationId === zoomAnimationId) {
				isZoomAnimating = false;
				syncScale(getPanzoom().getScale());
			}
		});
	}

	function stopZoomAnimation() {
		if (isZoomAnimating) {
			zoomAnimationId++;
			isZoomAnimating = false;
			syncScale(getPanzoom().getScale());
		}
	}

	/** One animation frame. Text is re-rendered only when the animation ends, in syncScale. */
	function applyZoomAtCenter(scale: number) {
		if (!viewportEl || !panzoom) {
			return;
		}
		const rect = viewportEl.getBoundingClientRect();
		panzoom.zoomToPoint(scale, {
			clientX: rect.left + rect.width / 2,
			clientY: rect.top + rect.height / 2,
		});
		context.setScale(panzoom.getScale());
	}

	/** Arrow keys and the zoom buttons share this step and the keyboard sensitivity. */
	function zoomByStep(direction: 1 | -1) {
		if (!panzoom) {
			return;
		}
		const sensitivity = parseNumber(context.plugin.settings.zoomSensitivityKeyboard) ?? 100;
		const from = isZoomAnimating ? Math.exp(logScaleTween.target) : panzoom.getScale();
		zoomToScale(scaleAfterKeyboardZoom(from, direction, sensitivity));
	}

	function syncScale(scale: number) {
		context.setScale(scale);
		if (scale > 1) {
			context.incrementUpdateOnZoomCounter();
		}
	}
	
	function onwheel(e: WheelEvent) {
		e.preventDefault();
		focusViewport();
		stopZoomAnimation();
		const action = wheelAction({
			ctrlKey: e.ctrlKey,
			deltaMode: e.deltaMode,
			deltaX: e.deltaX,
			deltaY: e.deltaY,
			wheelDeltaY: wheelDeltaYOf(e),
		});
		if (action === "pan") {
			const panzoomEl = getPanzoom();
			const pan = panzoomEl.getPan();
			const delta = panDeltaFromWheel(
				e.deltaX,
				e.deltaY,
				panzoomEl.getScale(),
				context.plugin.settings.reversePan === true,
			);
			panzoomEl.pan(pan.x + delta.x, pan.y + delta.y);
			e.stopPropagation();
			return;
		}
		const panzoomEl = getPanzoom();
		if (action === "zoom-touchpad") {
			const sensitivity = parseNumber(context.plugin.settings.zoomSensitivityTouchpad) ?? 100;
			panzoomEl.zoomToPoint(scaleAfterPinch(panzoomEl.getScale(), e.deltaY, sensitivity), e);
		} else {
			const sensitivity = parseNumber(context.plugin.settings.zoomSensitivityMouse) ?? 100;
			panzoomEl.zoomWithWheel(e, {step: 0.5 * sensitivity / 100});
		}
		syncScale(panzoomEl.getScale());
		e.stopPropagation();
	}
	
	function onpointerdown(e: PointerEvent) {
		// prevent auto-scroll
		e.preventDefault();
		focusViewport();
		stopZoomAnimation();
		draggingManager.onPointerDown(e);
		panstart = getPanzoom().getPan();
		e.stopPropagation();
	}
	
	function onpointermove(e: PointerEvent) {
		if (context.draggedTaskId != NoTaskId) {
			context.taskDraggingManager.onPointerMove(e);
			if (context.taskDraggingManager.isDragging) {
				context.updateTaskPositions(true);
			}
		} else {
			draggingManager.onPointerMove(e);
			if (draggingManager.isDragging) {
				// prevent auto-scroll
				e.preventDefault();
				// Capture the pointer so move events continue even if 
				// the mouse leaves the element during a fast drag
				(e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
				const scale = getPanzoom().getScale();
				getPanzoom().pan(
					panstart.x + draggingManager.deltaX/scale,
					panstart.y + draggingManager.deltaY/scale
				);
			}
		}
		e.stopPropagation();
	}
	
	function onpointerup(e: PointerEvent) {
		console.debug('handlePointerUp', e.pointerId, e.button);
		if (draggingManager.isDragging) {
			// Release the pointer capture
			(e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
		} else if (e.button as MouseDown == MouseDown.LEFT) {
			console.debug(`Window clicked + ${context.serializeForDebugging()}`);
			console.debug('selectedTaskId ' + context.selectedTaskId);
			context.pressedButtonCode = -1;
			context.setSelectedTaskId(-1);
			context.cancelReparenting();
			context.chosenBlockerId = NoTaskId;
			context.chosenBlockedId = NoTaskId;
			viewportEl!.focus();
			e.stopPropagation();
		}
		draggingManager.onPointerUp();
		context.finishTaskDragging(e, true);
	}
	
	function getPanzoom() {
		if (panzoom) {
			return panzoom;
		} else {
			throw new Error('No panzoom element');
		}
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	class="viewport"
	class:is-panning={draggingManager.mouseDown === MouseDown.MIDDLE}
	class:unselect={context.chosenBlockerId !== NoTaskId || context.chosenBlockedId !== NoTaskId}
	role="application"
	bind:this={viewportEl}
	tabindex="-1"
	{onwheel}
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	onkeydown={handleKey}
>
	<div
		class="scene"
		bind:this={sceneEl}
	>
		<svg class="svg-layer" overflow="visible">
			<defs>
				<marker id="arrow" markerWidth="5" markerHeight="10" refX="3" refY="3" orient="auto" markerUnits="strokeWidth">
					<path d="M-1,0 L-1,6 L4.5,3 z" fill="context-stroke" />
				</marker>
			</defs>
			<g class="svg-group">
			{#key context.versionedData.getConnectionsVersion()}
				{#each (context.versionedData.getTasks()
						.filter(t => !context.isTaskHidden(t.taskId))
						.filter(t => t.taskId !== RootTaskId)
						.filter(t => !context.versionedData.isBranchHidden(t.taskId))
				) as task (task.taskId)}
					<Connection
						startTaskId={task.parentId}
						endTaskId={task.taskId}
						{context}
						isBlockerConnection={false}
					/>
				{/each}
			{/key}
			</g>
		</svg>
		
		<div
			class="task-layer"
			role="presentation"
		>
			{#key context.versionedData.getViewUpdateCounter()}
				{#each context.versionedData.getTasks().filter(t => !context.isTaskHidden(t.taskId)) as task (task.taskId)}
					<Task taskId={task.taskId} {context} coords={context.getCurrentTaskPosition(task.taskId)}/>
				{/each}
			{/key}
		</div>
		
		<svg class="svg-layer" overflow="visible">
			<defs>
				<marker id="arrow" markerWidth="5" markerHeight="10" refX="3" refY="3" orient="auto" markerUnits="strokeWidth">
					<path d="M-1,0 L-1,6 L4.5,3 z" fill="context-stroke" />
				</marker>
			</defs>
			<g class="svg-group">
				{#if context.chosenBlockerId !== NoTaskId || context.chosenBlockedId !== NoTaskId || context.hoveredBlockerId !== NoTaskId || context.hoveredBlockedId !== NoTaskId}
					{#each (context.versionedData.getBlockerPairs().filter(
						p => {
							if (context.chosenBlockerId === NoTaskId && context.chosenBlockedId === NoTaskId) {
								return p.blocker === context.hoveredBlockerId || p.blocked === context.hoveredBlockedId;
							} else {
								return p.blocker === context.chosenBlockerId || p.blocked === context.chosenBlockedId;
							}
						}
					).filter(
						p => {
							const blockedT = context.versionedData.getTask(p.blocked);
							const blockerT = context.versionedData.getTask(p.blocker);
							return blockedT.status !== StatusCode.DONE && blockerT.status !== StatusCode.DONE && !blockerT.deleted && !blockedT.deleted;
						}
					)) as pair (pair.blocker + '-' + pair.blocked)}
						<Connection
							startTaskId={pair.blocker}
							endTaskId={pair.blocked}
							{context}
							isBlockerConnection={true}
						/>
					{/each}
				{/if}
			</g>
		</svg>
		
		{#if context.selectedTaskId !== -1}
			{#key context.selectedTaskId}
				<Toolbar context={context} taskId={context.selectedTaskId}/>
			{/key}
		{/if}
	</div>
</div>
<SettingsPanel {context}/>

<style>
	:global(.taskmap-view-container) {
		padding: 0 !important;
	}
	.viewport {
		width: 100%;
		height: 100%;
		overflow: hidden;
		position: relative;
		background: var(--tm-canvas-bg);
		touch-action: none; /* Prevents mobile browser interference */
	}
	.viewport.unselect {
		background: var(--tm-canvas-bg-unselect);
	}
	.viewport.is-panning {
		cursor: grabbing !important;
	}
	.viewport:not(.is-panning) {
		cursor: default;
	}
	.scene {
		width: 100%;
		height: 100%;
		position: absolute;
		top: 0;
		left: 0;
		/* Do NOT use flex centering here; it breaks coordinate math */
		transform-origin: 0 0;
	}
	.svg-layer {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.svg-group {
		display: flex;
		transform-style: preserve-3d;
		position: absolute;
		align-items: center;
		justify-content: center;
	}
	.task-layer {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		/*transform-origin: 0;*/
		/*align-items: center;*/
		/*justify-content: center;*/
		/*background-color: #1C1C1C;*/
		/* The 0.1deg rotation is invisible but forces high-res redraws */
		/*perspective: 1000px;*/
		/*transform: scale(var(--scale)) rotateX(0.1deg);*/
		will-change: transform;

		/* Prevents the browser from creating a low-res snapshot */
		/*backface-visibility: visible;*/

		/* Forces the browser to keep the vector data sharp */
		/*transform-style: preserve-3d;*/

		/* Ensure no blur filters are accidentally applied */
		/*filter: blur(0);*/
	}
	/* Ensure Tasks themselves have pointer-events: auto */
	:global(.task-layer > *) {
		pointer-events: auto;
	}
	/* Hide Obsidian popovers and tooltips when the 'is-dragging' class is present */
	:global(
		body.is-dragging-task .hover-popover,
		body.is-dragging-task .tooltip
	) {
		display: none !important;
		pointer-events: none !important;
	}
</style>
