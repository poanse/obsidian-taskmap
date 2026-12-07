import { ProjectData } from "./data/ProjectData.svelte";
import { type App, Notice, type TFile } from "obsidian";
import {
	parseProjectFileJson,
	TaskmapDataError,
	TASKMAP_FILE_SCHEMA_VERSION,
} from "./data/ProjectDataSchema";
import type { LayoutChoice } from "./types";

export { TaskmapDataError };

export function serializeProjectData(projectData: ProjectData) {
	return JSON.stringify(
		{
			schemaVersion: TASKMAP_FILE_SCHEMA_VERSION,
			tasks: [...projectData.tasks.values()],
			blockerPairs: projectData.blockerPairs,
			folderPath: projectData.folderPath,
			curTaskId: projectData.curTaskId,
			taskSizeOverrides: [...projectData.taskSizeOverrides.entries()].map(
				([taskId, { x, y }]) => ({ taskId, x, y }),
			),
			layout: projectData.layout,
			compact: projectData.compact,
			// Left out until chosen, so the map follows its layout's default.
			lineStyle: projectData.lineStyle,
			comments: projectData.comments,
		},
		null,
		2,
	);
}

/** Contents of a new map that uses the given layout. */
export function newMapData(layout: LayoutChoice) {
	const projectData = ProjectData.getDefault();
	projectData.setLayout(layout);
	return serializeProjectData(projectData);
}

export async function updateFile(
	app: App,
	file: TFile,
	projectData: ProjectData,
) {
	if (app.vault.getAbstractFileByPath(file.path) !== file) {
		return false;
	}
	await app.vault.modify(file, serializeProjectData(projectData));
	return true;
}

export async function loadProjectData(app: App, taskmapFile: TFile) {
	let projectData: ProjectData | undefined = undefined;
	try {
		const projectDataRaw = await app.vault.read(taskmapFile);
		projectData = deserializeProjectData(projectDataRaw);
	} catch (e) {
		console.error(
			`Taskmap rename hook: skipped invalid file ${taskmapFile.path} ${e}`,
		);
	}
	return projectData;
}

export function deserializeProjectData(data: string) {
	let parsed: unknown;
	try {
		parsed = JSON.parse(data);
	} catch (err) {
		new Notice(`Taskmap file could not be read: ${String(err)}`);
		throw new TaskmapDataError(
			`Taskmap file is not valid JSON. ${String(err)}`,
		);
	}
	const input = parseProjectFileJson(parsed);
	return new ProjectData(input);
}

export const DEFAULT_DATA = serializeProjectData(ProjectData.getDefault());
