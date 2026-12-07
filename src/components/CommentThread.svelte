<script lang="ts">
	import type {Context} from "../Context.svelte.js";
	import type {TaskId} from "../types";
	import {onMount} from "svelte";

	let {context, taskId}: {context: Context, taskId: TaskId} = $props();

	let comments = $derived(context.versionedData.getComments(taskId));
	let draft = $state("");
	let editingId = $state<string | null>(null);
	let editText = $state("");
	let confirmDeleteId = $state<string | null>(null);
	let composer = $state<HTMLTextAreaElement | undefined>(undefined);

	onMount(() => composer?.focus());

	function author() {
		return context.plugin.settings.commentAuthor;
	}

	function formatTime(iso: string) {
		if (!iso) {
			return "";
		}
		const time = window.moment(iso);
		return time.isValid() ? time.format("D MMM YYYY, HH:mm") : iso;
	}

	function add() {
		const text = draft.trim();
		if (text === "") {
			return;
		}
		context.versionedData.addComment(taskId, author(), text);
		draft = "";
		context.save();
	}

	function startEdit(id: string, text: string) {
		editingId = id;
		editText = text;
		confirmDeleteId = null;
	}

	function saveEdit() {
		if (editingId !== null && editText.trim() !== "") {
			context.versionedData.editComment(editingId, editText.trim());
			context.save();
		}
		editingId = null;
	}

	function toggleResolved(id: string, resolved: boolean) {
		context.versionedData.setCommentResolved(id, !resolved);
		context.save();
	}

	function remove(id: string) {
		if (confirmDeleteId !== id) {
			confirmDeleteId = id;
			return;
		}
		context.versionedData.deleteComment(id);
		confirmDeleteId = null;
		context.save();
	}

	/** Ctrl/Cmd+Enter saves, Escape in an edit cancels it. */
	function submitOnModEnter(e: KeyboardEvent, submit: () => void) {
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			submit();
		}
	}
</script>

<div class="tm-comments">
	{#if comments.length === 0}
		<p class="tm-comments-empty">No comments yet.</p>
	{/if}
	{#each comments as comment (comment.id)}
		<div class="tm-comment" class:resolved={comment.resolved}>
			<div class="tm-comment-meta">
				<span class="tm-comment-author">{comment.author || "Unknown"}</span>
				<span class="tm-comment-time">{formatTime(comment.createdAt)}</span>
				{#if comment.resolved}
					<span class="tm-comment-tag">Resolved</span>
				{/if}
			</div>
			{#if editingId === comment.id}
				<textarea
					class="tm-comment-input"
					rows="3"
					bind:value={editText}
					onkeydown={(e) => {
						if (e.key === "Escape") { e.stopPropagation(); editingId = null; }
						submitOnModEnter(e, saveEdit);
					}}
				></textarea>
				<div class="tm-comment-actions">
					<button class="mod-cta" onclick={saveEdit}>Save</button>
					<button onclick={() => editingId = null}>Cancel</button>
				</div>
			{:else}
				<div class="tm-comment-text">{comment.text}</div>
				<div class="tm-comment-actions">
					<button onclick={() => toggleResolved(comment.id, comment.resolved)}>
						{comment.resolved ? "Reopen" : "Resolve"}
					</button>
					<button onclick={() => startEdit(comment.id, comment.text)}>Edit</button>
					<button class:mod-warning={confirmDeleteId === comment.id} onclick={() => remove(comment.id)}>
						{confirmDeleteId === comment.id ? "Confirm delete" : "Delete"}
					</button>
				</div>
			{/if}
		</div>
	{/each}

	<div class="tm-comment-composer">
		<textarea
			class="tm-comment-input"
			rows="3"
			placeholder="Add a comment"
			bind:this={composer}
			bind:value={draft}
			onkeydown={(e) => submitOnModEnter(e, add)}
		></textarea>
		<div class="tm-comment-actions">
			<span class="tm-comment-hint">Ctrl/Cmd+Enter to send</span>
			<button class="mod-cta" disabled={draft.trim() === ""} onclick={add}>Comment</button>
		</div>
	</div>
</div>

<style>
	.tm-comments {
		display: flex;
		flex-direction: column;
		gap: var(--size-4-3);
	}
	.tm-comments-empty {
		color: var(--text-muted);
		margin: 0;
	}
	.tm-comment {
		padding: var(--size-4-2) var(--size-4-3);
		border-radius: var(--radius-m);
		background: var(--background-secondary);
		border: 1px solid var(--background-modifier-border);
	}
	.tm-comment.resolved {
		opacity: 0.6;
	}
	.tm-comment-meta {
		display: flex;
		gap: var(--size-4-2);
		align-items: baseline;
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
	}
	.tm-comment-author {
		font-weight: var(--font-semibold);
		color: var(--text-normal);
	}
	.tm-comment-tag {
		margin-left: auto;
		padding: 0 var(--size-4-2);
		border-radius: var(--radius-s);
		background: var(--background-modifier-success);
		color: var(--text-on-accent);
	}
	.tm-comment-text {
		margin: var(--size-4-1) 0 var(--size-4-2);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		user-select: text;
	}
	.tm-comment-actions {
		display: flex;
		gap: var(--size-4-2);
		justify-content: flex-end;
		align-items: center;
	}
	.tm-comment-hint {
		margin-right: auto;
		font-size: var(--font-ui-smaller);
		color: var(--text-faint);
	}
	.tm-comment-input {
		width: 100%;
		resize: vertical;
		margin-bottom: var(--size-4-2);
	}
</style>
