<script lang="ts">
	import type {TaskId} from "../types";
	import {isVerticalLayout} from "../types";
	import {
		NoTaskId,
		ParentToChildHorizontalGap,
		ParentToChildVerticalGap,
	} from "../NodePositionsCalculator";
	import {parentChildCurvePath} from "../parentChildCurve";
	import {blockerPath, connectionAnchor} from "../connectionGeometry";
	import type {Context} from "../Context.svelte";

	let {startTaskId, endTaskId, context, isBlockerConnection}: {
		startTaskId: TaskId,
		endTaskId: TaskId,
		context: Context,
		isBlockerConnection: boolean,
	} = $props();

	function isStartTaskDepthLE(start: TaskId, end: TaskId){
		return context.versionedData.getTask(start).depth <= context.versionedData.getTask(end).depth;
	}

	let vertical = $derived(isVerticalLayout(context.versionedData.getLayout()));
	let depthGap = $derived(vertical ? ParentToChildVerticalGap : ParentToChildHorizontalGap);
	let startTaskSize = $derived(context.getTaskSize(startTaskId));
	let endTaskSize = $derived(context.getTaskSize(endTaskId));

	let startPoint = $derived(connectionAnchor(
		context.getCurrentTaskPosition(startTaskId),
		startTaskSize,
		isStartTaskDepthLE(startTaskId, endTaskId),
		vertical,
	));
	let endPoint = $derived(connectionAnchor(
		context.getCurrentTaskPosition(endTaskId),
		endTaskSize,
		isStartTaskDepthLE(endTaskId, startTaskId),
		vertical,
	));
	let isUnselected = $derived(
		context.chosenBlockedId !== NoTaskId
		|| context.chosenBlockerId !== NoTaskId
	);

	// Calculate the path string reactively
	let pathData = $derived.by(() => {
		if (isBlockerConnection) {
			const along = (v: {x: number, y: number}) => vertical ? v.y : v.x;
			const elbow = context.chosenBlockerId !== NoTaskId
				? along(endPoint) + (isStartTaskDepthLE(endTaskId, startTaskId) ? 1 : -1) * depthGap / 2
				: along(startPoint) + (isStartTaskDepthLE(startTaskId, endTaskId) ? 1 : -1) * depthGap / 2;
			return blockerPath(startPoint, endPoint, elbow, vertical);
		} else {
			return parentChildCurvePath(startPoint, endPoint, vertical, context.versionedData.getLineStyle());
		}
	});
</script>

<path
	class="connection"
	class:isBlockerConnection={isBlockerConnection}
	class:unselect={isUnselected}
	d={pathData}
	fill="transparent"
	stroke-linecap="round"
	vector-effect="non-scaling-stroke"
	shape-rendering="geometricPrecision"
	marker-end={isBlockerConnection ? "url(#arrow)": "none"}
/>

<style>
	path {
		position: absolute;
		transition: stroke 0.2s;
		pointer-events: none; /* Let clicks pass through to nodes below */
		stroke: var(--tm-connection);
		stroke-width: 3;
	}
	.connection.unselect {
		stroke: color-mix(in srgb, var(--tm-connection) 100%, var(--tm-dim-target) 50%);
	}
	.connection.isBlockerConnection {
		stroke: var(--tm-connection-blocker);
	}
</style>
