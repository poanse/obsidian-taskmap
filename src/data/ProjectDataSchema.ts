import * as v from "valibot";
import type { FlatErrors } from "valibot";
import { StatusCode, type BlockerPair, type TaskData } from "../types";
import { normaliseComments, type TaskComment } from "./comments";

/**
 * Bump when the on-disk JSON shape changes (migrations can branch on this).
 * v2: normalize sibling priorities after reparent
 * v3: added taskSizeOverride
 */
export const TASKMAP_FILE_SCHEMA_VERSION = 3 as const;

const statusCodeSchema = v.picklist([
	StatusCode.DRAFT,
	StatusCode.READY,
	StatusCode.IN_PROGRESS,
	StatusCode.DONE,
] as const);

const taskDataSchema = v.object({
	name: v.string(),
	path: v.optional(v.string()),
	taskId: v.pipe(v.number(), v.integer()),
	status: statusCodeSchema,
	deleted: v.boolean(),
	parentId: v.pipe(v.number(), v.integer()),
	depth: v.pipe(v.number(), v.integer()),
	priority: v.pipe(v.number(), v.integer()),
	hidden: v.boolean(),
});

const blockerPairSchema = v.object({
	blocker: v.pipe(v.number(), v.integer()),
	blocked: v.pipe(v.number(), v.integer()),
});

const taskSizeOverrideSchema = v.object({
	taskId: v.pipe(v.number(), v.integer()),
	x: v.number(),
	y: v.number(),
});

export type TaskSizeOverrideEntry = { taskId: number; x: number; y: number };

// Only taskId and text are required, so an agent can append a comment by hand.
const commentSchema = v.object({
	id: v.optional(v.string()),
	taskId: v.pipe(v.number(), v.integer()),
	author: v.optional(v.string()),
	text: v.string(),
	createdAt: v.optional(v.string()),
	resolved: v.optional(v.boolean()),
});

export const projectFileSchema = v.object({
	schemaVersion: v.optional(
		v.pipe(
			v.number(),
			v.integer(),
			v.minValue(1),
			v.maxValue(TASKMAP_FILE_SCHEMA_VERSION),
		),
	),
	tasks: v.array(taskDataSchema),
	blockerPairs: v.optional(v.array(blockerPairSchema)),
	folderPath: v.optional(v.string()),
	curTaskId: v.pipe(v.number(), v.integer()),
	taskSizeOverrides: v.optional(v.array(taskSizeOverrideSchema)),
	// A string rather than a picklist, so a layout added later doesn't make the file unreadable.
	layout: v.optional(v.string()),
	compact: v.optional(v.boolean()),
	// A string for the same reason as layout. Missing means the layout's default.
	lineStyle: v.optional(v.string()),
	// Optional, so files saved before comments existed still load.
	comments: v.optional(v.array(commentSchema)),
});

export type ProjectFileParsed = {
	schemaVersion: number | undefined;
	tasks: TaskData[];
	blockerPairs: BlockerPair[];
	folderPath: string | undefined;
	curTaskId: number;
	taskSizeOverrides: TaskSizeOverrideEntry[];
	layout?: string;
	compact?: boolean;
	lineStyle?: string;
	comments?: TaskComment[];
};

export class TaskmapDataError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "TaskmapDataError";
	}
}

function formatFlattenedIssues(
	flat: FlatErrors<typeof projectFileSchema>,
): string {
	const parts: string[] = [];
	if (flat.root?.length) {
		parts.push(...flat.root);
	}
	if (flat.nested) {
		for (const [path, msgs] of Object.entries(flat.nested)) {
			if (msgs?.length) {
				parts.push(`${path}: ${msgs.join(", ")}`);
			}
		}
	}
	if (flat.other?.length) {
		parts.push(...flat.other);
	}
	return parts.join("; ");
}

export function parseProjectFileJson(parsed: unknown): ProjectFileParsed {
	const result = v.safeParse(projectFileSchema, parsed);
	if (!result.success) {
		const flat = v.flatten(result.issues);
		const detail = formatFlattenedIssues(flat);
		throw new TaskmapDataError(
			detail || "Taskmap file does not match the expected structure.",
		);
	}
	const o = result.output;
	return {
		schemaVersion: o.schemaVersion,
		tasks: o.tasks,
		blockerPairs: o.blockerPairs ?? [],
		folderPath: o.folderPath,
		curTaskId: o.curTaskId,
		taskSizeOverrides: o.taskSizeOverrides ?? [],
		layout: o.layout,
		compact: o.compact,
		lineStyle: o.lineStyle,
		comments: normaliseComments(o.comments ?? []),
	};
}
