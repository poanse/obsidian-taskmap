import { LayoutChoice } from "./types";

export const LAYOUT_LABELS: Record<LayoutChoice, string> = {
	[LayoutChoice.Tree]: "Tree",
	[LayoutChoice.DoubleRow]: "Double row",
	[LayoutChoice.TopDown]: "Top down",
};

/** The View options menu, in order. Keys 1, 2 and 3 pick these while it is open. */
export const VIEW_OPTIONS: Array<{ layout: LayoutChoice; label: string }> = [
	{ layout: LayoutChoice.Tree, label: "Tree (left to right)" },
	{ layout: LayoutChoice.TopDown, label: "Top-down (flowchart)" },
	{ layout: LayoutChoice.DoubleRow, label: "Double row" },
];

/** The option a number key picks, or undefined for any other key. */
export function viewOptionForKey(key: string): LayoutChoice | undefined {
	const idx = Number(key) - 1;
	return Number.isInteger(idx) ? VIEW_OPTIONS[idx]?.layout : undefined;
}
