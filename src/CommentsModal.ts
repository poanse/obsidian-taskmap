import { Modal } from "obsidian";
import { mount, unmount } from "svelte";
import type { Context } from "./Context.svelte.js";
import { delink } from "./LinkManager";
import type { TaskId } from "./types";
import CommentThread from "./components/CommentThread.svelte";

/** The comment thread of one task. */
export class CommentsModal extends Modal {
	private thread: ReturnType<typeof mount> | null = null;

	constructor(
		private readonly context: Context,
		private readonly taskId: TaskId,
	) {
		super(context.app);
	}

	onOpen() {
		const name = delink(
			this.context.versionedData.getTask(this.taskId).name,
		);
		this.setTitle(name ? `Comments: ${name}` : "Comments");
		this.modalEl.addClass("taskmap-comments-modal");
		this.thread = mount(CommentThread, {
			target: this.contentEl,
			props: { context: this.context, taskId: this.taskId },
		});
	}

	onClose() {
		if (this.thread) {
			void unmount(this.thread);
			this.thread = null;
		}
		this.contentEl.empty();
	}
}
