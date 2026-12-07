import { addIcon, normalizePath, Notice, Plugin, TFolder } from "obsidian";
import { TASKMAP_VIEW_TYPE, TaskmapView } from "./TaskmapView";
import {
	DEFAULT_SETTINGS,
	isThemeChoice,
	type TaskmapSettings,
} from "./TaskmapSettings";
import { isLayoutChoice } from "./types";
import { TaskmapSettingTab } from "./TaskmapSettingTab";
import { FileWatcherWithCache } from "./FileWatcherWithCache";
import { LOGO_CONTENT, LOGO_NAME } from "./Constants";
import { newMapData } from "./SaveManager";
import type { ClipNode } from "./data/taskClipboard";
import "./theme.css";

export const FILE_EXTENSION = "taskmap";
const MAX_NAME_SUFFIX = 10;

export default class TaskmapPlugin extends Plugin {
	declare settings: TaskmapSettings;
	/** Branches copied or cut from any open map, with the outline written to the system clipboard. */
	taskClipboard: { nodes: ClipNode[]; text: string } | null = null;
	private readonly filewatcher = new FileWatcherWithCache();

	async onload() {
		await this.loadSettings();
		this.registerView(
			TASKMAP_VIEW_TYPE,
			(leaf) => new TaskmapView(leaf, this),
		);
		this.registerExtensions([FILE_EXTENSION], TASKMAP_VIEW_TYPE);

		addIcon(LOGO_NAME, LOGO_CONTENT);
		this.addRibbonIcon(LOGO_NAME, "New taskmap", (_evt: MouseEvent) => {
			void this.createAndOpenDrawing();
		});
		this.addCommand({
			id: "create-map",
			name: "Create new map",
			callback: () => void this.createAndOpenDrawing(),
		});
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (!(file instanceof TFolder)) {
					return;
				}
				menu.addItem((item) =>
					item
						.setSection("action-primary")
						.setTitle("New taskmap")
						.setIcon(LOGO_NAME)
						.onClick(() => void this.createAndOpenDrawing(file.path)),
				);
			}),
		);

		this.addSettingTab(new TaskmapSettingTab(this.app, this));

		this.filewatcher.initFromVault(this.app);
		this.filewatcher.registerTaskmapVaultHooks(this);
	}

	public async createAndOpenDrawing(
		folderPath = "",
	): Promise<string | null> {
		const baseName = `Example_${window.moment().format("YY-MM-DD_hh.mm.ss")}`;
		const path = this.getAvailableTaskmapPath(folderPath, baseName);
		if (path === null) {
			new Notice(
				"Couldn't create a taskmap: too many files with the same name.",
			);
			return null;
		}
		const file = await this.app.vault.create(
			path,
			newMapData(this.settings.defaultLayout),
		);

		const leaf = this.app.workspace.getLeaf("tab");

		await leaf.openFile(file, { active: true });

		await leaf.setViewState({
			type: TASKMAP_VIEW_TYPE,
			state: leaf.view.getState(),
		});

		await this.app.workspace.revealLeaf(leaf);

		return file.path;
	}

	private getAvailableTaskmapPath(
		folderPath: string,
		baseName: string,
	): string | null {
		for (let i = 0; i <= MAX_NAME_SUFFIX; i++) {
			const name = i === 0 ? baseName : `${baseName}_${i}`;
			const path = normalizePath(
				`${folderPath}/${name}.${FILE_EXTENSION}`,
			);
			if (!this.app.vault.getAbstractFileByPath(path)) {
				return path;
			}
		}
		return null;
	}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			await this.loadData(),
		) as TaskmapSettings;
		if (!isThemeChoice(this.settings.theme)) {
			this.settings.theme = DEFAULT_SETTINGS.theme;
		}
		if (!isLayoutChoice(this.settings.defaultLayout)) {
			this.settings.defaultLayout = DEFAULT_SETTINGS.defaultLayout;
		}
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.applyThemeToOpenViews();
	}

	applyThemeToOpenViews() {
		this.app.workspace
			.getLeavesOfType(TASKMAP_VIEW_TYPE)
			.forEach((leaf) => {
				if (leaf.view instanceof TaskmapView) {
					leaf.view.applyTheme();
				}
			});
	}
}
