import { LayoutChoice } from "./types";

export const LAYOUT_LABELS: Record<LayoutChoice, string> = {
	[LayoutChoice.Tree]: "Tree",
	[LayoutChoice.DoubleRow]: "Double row",
	[LayoutChoice.TopDown]: "Top down",
};

/** Order the layout button steps through. */
export const LAYOUT_CYCLE: LayoutChoice[] = [
	LayoutChoice.Tree,
	LayoutChoice.TopDown,
	LayoutChoice.DoubleRow,
];

export function nextLayout(layout: LayoutChoice): LayoutChoice {
	const idx = LAYOUT_CYCLE.indexOf(layout);
	return LAYOUT_CYCLE[(idx + 1) % LAYOUT_CYCLE.length];
}

export function layoutButtonTooltip(layout: LayoutChoice): string {
	return `Layout: ${LAYOUT_LABELS[layout]} (click for ${LAYOUT_LABELS[nextLayout(layout)]})`;
}
