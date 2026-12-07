import { LayoutChoice, LineStyle } from "./types";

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

export const LINE_STYLE_LABELS: Record<LineStyle, string> = {
	[LineStyle.RightAngle]: "Right-angle",
	[LineStyle.Curved]: "Curved",
};

/** Line style of a map that has not chosen one: right angles for top down, curves otherwise. */
export function defaultLineStyle(layout: LayoutChoice): LineStyle {
	return layout === LayoutChoice.TopDown
		? LineStyle.RightAngle
		: LineStyle.Curved;
}

export function otherLineStyle(style: LineStyle): LineStyle {
	return style === LineStyle.RightAngle
		? LineStyle.Curved
		: LineStyle.RightAngle;
}

export function lineStyleButtonTooltip(style: LineStyle): string {
	return `Lines: ${LINE_STYLE_LABELS[style]} (click for ${LINE_STYLE_LABELS[otherLineStyle(style)]})`;
}
