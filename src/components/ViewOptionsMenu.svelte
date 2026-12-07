<script lang="ts">
	import type {Context} from "../Context.svelte.js";
	import {VIEW_OPTIONS, viewOptionForKey} from "../layoutOptions";
	import type {LayoutChoice} from "../types";

	let {context, anchor}: {context: Context, anchor: HTMLElement | undefined} = $props();

	let current = $derived(context.versionedData.getLayout());

	function choose(layout: LayoutChoice) {
		context.setLayout(layout);
		context.viewOptionsOpen = false;
	}

	/** Closes on a press outside the button and menu. */
	function onWindowPointerDown(e: PointerEvent) {
		if (anchor && e.target instanceof Node && !anchor.contains(e.target)) {
			context.viewOptionsOpen = false;
		}
	}

	function onWindowKeyDown(e: KeyboardEvent) {
		if (e.key === "Escape") {
			context.viewOptionsOpen = false;
			e.stopPropagation();
			return;
		}
		const layout = viewOptionForKey(e.key);
		if (layout !== undefined && !e.metaKey && !e.ctrlKey && !e.altKey) {
			e.preventDefault();
			e.stopPropagation();
			choose(layout);
		}
	}
</script>

<svelte:window onpointerdowncapture={onWindowPointerDown} onkeydowncapture={onWindowKeyDown}/>

<div class="view-options" role="menu" aria-label="View options">
	{#each VIEW_OPTIONS as option, idx (option.layout)}
		<button
			class="view-option"
			class:active={option.layout === current}
			role="menuitemradio"
			aria-checked={option.layout === current}
			onpointerdown={(e) => e.stopPropagation()}
			onpointerup={(e) => { e.stopPropagation(); choose(option.layout); }}
		>
			<span class="view-option-number">{idx + 1}</span>
			<span>{option.label}</span>
		</button>
	{/each}
</div>

<style>
	.view-options {
		position: absolute;
		bottom: calc(100% + 10px);
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 4px;
		min-width: 190px;
		background: var(--tm-surface-bg);
		border: 2px solid var(--tm-surface-border);
		border-radius: 8px;
		box-shadow: 0px 4px 8px 0px var(--tm-panel-shadow);
		z-index: 10;
	}
	.view-option {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		height: 28px;
		padding: 0 8px;
		border: none;
		border-radius: 4px;
		background: transparent;
		box-shadow: none;
		color: var(--tm-text);
		font-size: 13px;
		text-align: left;
		cursor: pointer;
		white-space: nowrap;
	}
	.view-option:hover {
		background: var(--tm-surface-hover);
	}
	.view-option.active {
		background: var(--tm-surface-hover);
		color: var(--tm-icon-active);
		font-weight: 600;
	}
	.view-option-number {
		width: 14px;
		color: var(--tm-text-muted);
		font-variant-numeric: tabular-nums;
	}
	.view-option.active .view-option-number {
		color: var(--tm-icon-active);
	}
</style>
