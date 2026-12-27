import { contrastRatio } from "../ui/contrast";
import type { SkinId } from "./frames";

/** The colours of a book (docs/spec/book-colors.md). Each one is optional: a missing one keeps the skin's own. */
export const EDGE_COLORS = ["locked", "active", "complete", "incoming", "outgoing"] as const;
export const TEXT_COLORS = ["campaign", "group", "chapter", "page", "quest", "description", "goals", "rewards"] as const;
export type EdgeColor = typeof EDGE_COLORS[number];
export type TextColor = typeof TEXT_COLORS[number];
export type BookColors = { edges?: Partial<Record<EdgeColor, string>>; text?: Partial<Record<TextColor, string>> };
export type Rgb = [number, number, number];

export const COLOR = /^#[0-9A-F]{6}$/;
/** What an author typed or pasted, as a stored colour. */
export function parseColor(text: string) {
  const color = "#" + text.trim().replace(/^#/, "").toUpperCase();
  return COLOR.test(color) ? color : undefined;
}
export const bytesOf = (color: string): Rgb => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)) as Rgb;
/** JSON UI writes colours from 0 to 1. */
export const uiColor = (color: string): Rgb => bytesOf(color).map(value => Number((value / 255).toFixed(4))) as Rgb;
const hex = (color: readonly number[]) => "#" + color.map(value => Math.round(value * 255).toString(16).padStart(2, "0")).join("").toUpperCase();

/** The journal has its own paper and ink. */
export const bookColors = (config: { colors?: BookColors }, skin: SkinId) => skin === "journal" ? undefined : config.colors;

export const HOVER_EDGE_INCOMING: Rgb = [0.35, 0.65, 1.0];
export const HOVER_EDGE_OUTGOING: Rgb = [1.0, 0.85, 0.25];
export const hoverColor = (kind: "incoming" | "outgoing", colors?: BookColors): Rgb => {
  const own = colors?.edges?.[kind];
  return own ? uiColor(own) : kind === "incoming" ? HOVER_EDGE_INCOMING : HOVER_EDGE_OUTGOING;
};

const EDGE_DEFAULTS: Record<EdgeColor, string> = {
  locked: "#615C6E", active: "#857D9A", complete: "#5EB466", incoming: hex(HOVER_EDGE_INCOMING), outgoing: hex(HOVER_EDGE_OUTGOING),
};
export const LIGHT_HEADING: Rgb = [0.92, 0.94, 0.97];
export const DARK_TITLE: Rgb = [0.137, 0.137, 0.137];
export const DARK_HEADING: Rgb = [0.16, 0.16, 0.16];
export const GOALS_COLOR: Rgb = [0.05, 0.9, 0.9];
export const REWARDS_COLOR: Rgb = [1, 0.65, 0.06];

export function defaultColor(kind: "edges" | "text", name: EdgeColor | TextColor, skin: SkinId): string {
  if (kind === "edges") return EDGE_DEFAULTS[name as EdgeColor];
  const dark = skin === "btb" || skin === "blueprint";
  if (name === "page") return hex(dark ? LIGHT_HEADING : DARK_TITLE);
  if (name === "quest") return hex(dark ? LIGHT_HEADING : DARK_HEADING);
  if (name === "goals") return hex(GOALS_COLOR);
  if (name === "rewards") return hex(REWARDS_COLOR);
  return "#FFFFFF";
}

/** Blueprint has no title bar, so no page title. */
export const shownTexts = (skin: SkinId) => TEXT_COLORS.filter(name => name !== "page" || skin !== "blueprint");

/** The flat colour behind a text. Pictures and a see-through canvas are not known here. */
function paper(name: TextColor, skin: SkinId) {
  if (name === "campaign" || name === "group" || name === "chapter") return skin === "blueprint" ? "#2E3033" : skin === "btb" ? "#181A20" : "#1C1C1C";
  if (skin === "blueprint") return "#2F323B";
  if (skin === "btb") return "#1E2128";
  return name === "page" || name === "quest" ? "#C6C6C6" : "#4B4B4B";
}
export const MIN_TEXT_CONTRAST = 3;
export const hardToRead = (name: TextColor, color: string, skin: SkinId) => contrastRatio(color, paper(name, skin)) < MIN_TEXT_CONTRAST;

/** The same colours with one set or, without a value, back to the skin's own. Nothing left means no setting. */
export function withColor(colors: BookColors | undefined, kind: "edges" | "text", name: EdgeColor | TextColor, value: string | undefined): BookColors | undefined {
  const group: Partial<Record<string, string>> = { ...colors?.[kind] };
  if (value) group[name] = value; else delete group[name];
  const next: BookColors = { ...colors };
  if (Object.keys(group).length) next[kind] = group; else delete next[kind];
  return Object.keys(next).length ? next : undefined;
}
