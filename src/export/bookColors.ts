import { HOVER_EDGE_INCOMING, HOVER_EDGE_OUTGOING, hoverColor, uiColor, type BookColors, type TextColor } from "../skin/colors";
import type { UiControl } from "./jsonUi";

const TEXTS: Record<string, TextColor> = {
  campaign: "campaign", title: "page", heading: "quest", description: "description", goals: "goals", rewards: "rewards",
};
const ROWS: Record<string, TextColor> = { chapter_row: "chapter", group_row: "group" };

/** Puts an author's colours on the texts and the lines that light up under the pointer. Boards and dialogs are not passed here. */
export function paintBook<T extends UiControl | Record<string, UiControl>[]>(root: T, colors: BookColors | undefined): T {
  if (!colors) return root;
  const paint = (name: string, control: UiControl, row?: TextColor) => {
    const own = control.type === "label" ? colors.text?.[(name === "caption" ? row : TEXTS[name])!] : undefined;
    if (own) control.color = uiColor(own);
    if (name.startsWith("hover_edge_")) {
      if (control.color === HOVER_EDGE_INCOMING) control.color = hoverColor("incoming", colors);
      else if (control.color === HOVER_EDGE_OUTGOING) control.color = hoverColor("outgoing", colors);
    }
    for (const group of control.controls ?? []) for (const [key, child] of Object.entries(group)) paint(key, child, ROWS[name]);
  };
  const groups: Record<string, UiControl>[] = Array.isArray(root) ? root : (root as UiControl).controls ?? [];
  for (const group of groups) for (const [name, control] of Object.entries(group)) paint(name, control);
  return root;
}
