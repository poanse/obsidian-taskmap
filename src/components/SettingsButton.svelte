<script lang="ts">
	import type {Context} from "../Context.svelte.js";
	import {SettingsIconCode} from "../types";
	import {getTooltipTextSettings, tooltip} from "../Tooltip";
	import {canZoomInDirection, isDefaultZoomScale} from "../viewportInput";
	import {CircleQuestionMark, CornerDownRight, Minus, Network, Plus, Redo2, RotateCw, Settings, Spline, Split, Undo2} from 'lucide-svelte';
	import {LayoutChoice, LineStyle} from "../types";
	import {layoutButtonTooltip, lineStyleButtonTooltip} from "../layoutOptions";
	import { ProjectSettingsModal } from "src/ProjectSettingsModal.js";
	import { ShortcutsModal } from "src/ShortcutsModal.js";

	let { iconCode,	context }: { iconCode: SettingsIconCode, context: Context } = $props();

	let isPressedDown = $state(false);
	let layout = $derived(context.versionedData.getLayout());
	let lineStyle = $derived(context.versionedData.getLineStyle());
	let tooltipText = $derived(
		iconCode === SettingsIconCode.LAYOUT
			? layoutButtonTooltip(layout)
			: iconCode === SettingsIconCode.LINE_STYLE
				? lineStyleButtonTooltip(lineStyle)
				: getTooltipTextSettings(iconCode)
	);
	
	function onpointerdown(event: MouseEvent) {
		isPressedDown = true;
		event.preventDefault();
		event.stopPropagation();
	}
	
	function onBlur() {
		isPressedDown = false;
	}

	let isButtonDisabled = $derived(
		(iconCode == SettingsIconCode.NONE)
		|| (iconCode == SettingsIconCode.SETTINGS_UNDO && !context.versionedData.canUndo())
		|| (iconCode == SettingsIconCode.SETTINGS_REDO && !context.versionedData.canRedo())
		|| (iconCode == SettingsIconCode.ZOOM_OUT && !canZoomInDirection(context.scale, -1))
		|| (iconCode == SettingsIconCode.ZOOM_IN && !canZoomInDirection(context.scale, 1))
		|| (iconCode == SettingsIconCode.ZOOM_RESET && isDefaultZoomScale(context.scale))
	);
	
	function onpointerup(event: MouseEvent) {
		if (!isPressedDown) {
			return;
		}
		if (isButtonDisabled) {
			return;
		}
		isPressedDown = false;
		event.stopPropagation();
		
		if (iconCode == SettingsIconCode.SETTINGS_UNDO) {
			context.versionedData.undo();
			context.save();
			context.updateTaskPositions();
		} else if (iconCode == SettingsIconCode.SETTINGS_REDO) {
			context.versionedData.redo();
			context.save();
			context.updateTaskPositions();
		} else if (iconCode == SettingsIconCode.SETTINGS_MENU) {
			new ProjectSettingsModal(context).open();
		} else if (iconCode == SettingsIconCode.ZOOM_OUT) {
			context.zoomByStep(-1);
		} else if (iconCode == SettingsIconCode.ZOOM_IN) {
			context.zoomByStep(1);
		} else if (iconCode == SettingsIconCode.ZOOM_RESET) {
			context.resetZoom();
		} else if (iconCode == SettingsIconCode.SHORTCUTS) {
			new ShortcutsModal(context).open();
		} else if (iconCode == SettingsIconCode.LAYOUT) {
			context.cycleLayout();
		} else if (iconCode == SettingsIconCode.LINE_STYLE) {
			context.toggleLineStyle();
		}
	}

	let classString = $derived(`
		${(isPressedDown && !isButtonDisabled) ? 'is-pressed-down ': '' }
	`);
</script>

<div class="button"
	 use:tooltip={tooltipText}
	 class:disabled={isButtonDisabled}
	 class:no-pan={true}
	 class:is-pressed-down={isPressedDown}
	 {onpointerdown}
	 {onpointerup}
	 onpointerleave={onBlur}
	 onclick={(event: MouseEvent) => {
		 event.stopPropagation();
	 }}
	 role="presentation"
	 tabindex="-1"
>
	{#if iconCode === SettingsIconCode.SETTINGS_MENU}
		<Settings class={classString}/>
	{:else if iconCode === SettingsIconCode.SETTINGS_UNDO}
		<Undo2 class={classString}/>
	{:else if iconCode === SettingsIconCode.SETTINGS_REDO}
		<Redo2 class={classString}/>
	{:else if iconCode === SettingsIconCode.ZOOM_OUT}
		<Minus class={classString}/>
	{:else if iconCode === SettingsIconCode.ZOOM_RESET}
		<RotateCw class={classString}/>
	{:else if iconCode === SettingsIconCode.ZOOM_IN}
		<Plus class={classString}/>
	{:else if iconCode === SettingsIconCode.SHORTCUTS}
		<CircleQuestionMark class={classString}/>
	{:else if iconCode === SettingsIconCode.LAYOUT}
		<!-- The icon shows the current layout: a hierarchy growing right, down, or splitting both ways. -->
		{#if layout === LayoutChoice.TopDown}
			<Network class={classString}/>
		{:else if layout === LayoutChoice.DoubleRow}
			<Split class={classString} style="transform: rotate(90deg);"/>
		{:else}
			<Network class={classString} style="transform: rotate(-90deg);"/>
		{/if}
	{:else if iconCode === SettingsIconCode.LINE_STYLE}
		<!-- The icon shows the current line style. -->
		{#if lineStyle === LineStyle.RightAngle}
			<CornerDownRight class={classString}/>
		{:else}
			<Spline class={classString}/>
		{/if}
	{/if}
</div>

<style>
	.button {
		width: 24px;
		height: 24px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0;
		padding: 0;
		/*background-color: #e0e0e0;*/
		cursor: pointer;
		border-radius: 4px;
		user-select: none;

		/*background-color: #1E1E1E;*/

		/* This handles the smooth color change for the SVG and Text */
		transition: background-color 0.2s, color 0.2s;
		
		:global(svg) {
			transition: stroke 0.2s;
			width: 14px;
			height: 14px;
			stroke: var(--tm-icon);
			fill: none;
			stroke-width: 2;
			stroke-linecap: round;
			stroke-linejoin: round;
			will-change: transform,scale,translate;
		}
	}

	.button.disabled {
		color: color-mix(in srgb, var(--tm-text-muted) 100%, var(--tm-dim-target) 50%);
		
		:global(svg) {
			stroke: var(--tm-icon-disabled);
		}
		:global(svg.done) {
			stroke: color-mix(in srgb, var(--tm-done-icon) 100%, var(--tm-dim-target) 50%);
		}
	}
	
	.button:hover:not(.disabled){
		background-color: var(--tm-surface-hover);
		/*border-color: red;*/
		border-width: 0;
		outline: none;
	}
	
	.button.is-pressed-down:not(.disabled){
		background-color: var(--tm-surface-hover);
		color: var(--tm-icon-active);
		:global(svg) {
			stroke: var(--tm-icon-active);
		}
	}
</style>
