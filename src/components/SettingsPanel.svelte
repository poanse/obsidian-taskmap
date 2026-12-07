<script lang="ts">
	import {SETTINGS_PANEL_GROUP_GAP} from "../Constants";
	import type {Context} from "../Context.svelte.js";
	import {SettingsIconCode} from "../types";
	import SettingsButton from "./SettingsButton.svelte";
	import ViewOptionsMenu from "./ViewOptionsMenu.svelte";
	
	let { context }: { context: Context } = $props();
	let viewOptionsAnchor = $state<HTMLElement | undefined>(undefined);
</script>

{#if !context.taskDraggingManager.isDragging}
	<div
		class="settings-panel"
		style:--settings-panel-group-gap="{SETTINGS_PANEL_GROUP_GAP}px"
		role="toolbar"
		tabindex="-1"
		onclick={(e) => e.stopPropagation()}
		onkeydown={(e) => e.stopPropagation()}
		onpointerdown={(e) => e.stopPropagation()}
		onpointerup={(e) => e.stopPropagation()}
	>
		<SettingsButton iconCode={SettingsIconCode.SETTINGS_MENU} {context}/>
		<div class="undo-redo-container">
			<SettingsButton iconCode={SettingsIconCode.SETTINGS_UNDO} {context}/>
			<SettingsButton iconCode={SettingsIconCode.SETTINGS_REDO} {context}/>
		</div>
		<div class="zoom-container">
			<SettingsButton iconCode={SettingsIconCode.ZOOM_IN} {context}/>
			<SettingsButton iconCode={SettingsIconCode.ZOOM_RESET} {context}/>
			<SettingsButton iconCode={SettingsIconCode.ZOOM_OUT} {context}/>
		</div>
		<div class="view-options-anchor" bind:this={viewOptionsAnchor}>
			<SettingsButton iconCode={SettingsIconCode.LAYOUT} {context}/>
			{#if context.viewOptionsOpen}
				<ViewOptionsMenu {context} anchor={viewOptionsAnchor}/>
			{/if}
		</div>
		<SettingsButton iconCode={SettingsIconCode.SHORTCUTS} {context}/>
	</div>
{/if}

<style>
	/* Figma: x 0, y 2, blur 4, spread 0, color #000000 (use the same opacity as in Figma) */
	.settings-panel {
		box-shadow: 0px 4px 8px 0px var(--tm-panel-shadow);
		gap: var(--settings-panel-group-gap);
		padding: 4px 4px;
		background: var(--tm-panel-bg);
		border-radius: 4px;
		border-color: var(--tm-panel-bg);
		border-style: solid;
		border-width: 2px;
		display: flex;
		flex-direction: row;
		justify-content: center;
		align-items: center;
		position: absolute;
		will-change: transform,scale,translate;
		width: max-content;
		height: 28px;
		bottom: 15px;
		left: 15px;
		/*transform: translate(-50%, -50%);*/
	}
	.undo-redo-container,
	.zoom-container {
		display: flex;
		flex-direction: row;
		justify-content: center;
		align-items: center;
	}
	.view-options-anchor {
		position: relative;
		display: flex;
	}
</style>
