import { BLUEPRINT_HEAD, BLUEPRINT_SIDE, BLUEPRINT_SIDE_CLEAR, BLUEPRINT_TOOL, BLUEPRINT_TOOLS, BLUEPRINT_TOOLS_CLEAR, blueprintTexture, type BlueprintTool } from "../skin/blueprint";
import { tooltipContents } from "./detailUi";
import type { UiControl } from "./jsonUi";

type Length = number | string;
const image = (texture: string, x: Length, y: Length, w: Length, h: Length, layer: number, anchor = "top_left"): UiControl => ({
  type: "image", texture, layer, keep_ratio: false, offset: [x, y], size: [w, h], anchor_from: anchor, anchor_to: anchor,
});
const line = (x: Length, y: Length, w: Length, h: Length, anchor = "top_left", layer = 2) =>
  image(blueprintTexture("line"), x, y, w, h, layer, anchor);

const clear = (percent: number) => 1 - percent / 100;

/**
 * One sheet of paper under the whole book, and two columns that let it through.
 * A book of a fixed size is wrapped in a line; a full-screen one ends at the screen.
 */
export function blueprintBook(full: boolean): Record<string, UiControl>[] {
  const edge = (x: number, y: number, w: Length, h: Length, anchor: string) => line(x, y, w, h, anchor);
  return [
    { canvas_shade: image(blueprintTexture("canvas"), 0, 0, "100%", "100%", 0) },
    // The lines stay put, so they also show where a phone drags the page past its end and beside the scroll bar.
    { canvas_grid: blueprintGrid() },
    { side_chapters: { ...image(blueprintTexture("side"), 0, 0, BLUEPRINT_SIDE, "100%", 1), alpha: clear(BLUEPRINT_SIDE_CLEAR) } },
    { side_chapters_line: line(BLUEPRINT_SIDE - 1, 0, 1, "100%") },
    { side_head_line: line(0, BLUEPRINT_HEAD, BLUEPRINT_SIDE, 1) },
    { side_tools: { ...image(blueprintTexture("side"), 0, 0, BLUEPRINT_TOOLS, "100%", 1, "top_right"), alpha: clear(BLUEPRINT_TOOLS_CLEAR) } },
    { side_tools_line: line(1 - BLUEPRINT_TOOLS, 0, 1, "100%", "top_right") },
    { side_close_line: line(0, BLUEPRINT_HEAD, BLUEPRINT_TOOLS, 1, "top_right") },
    ...(full ? [] : [
      { outline_top: edge(-1, -1, "100% + 2px", 1, "top_left") },
      { outline_bottom: edge(-1, 1, "100% + 2px", 1, "bottom_left") },
      { outline_left: edge(-1, 0, 1, "100%", "top_left") },
      { outline_right: edge(1, 0, 1, "100%", "top_right") },
    ]),
  ];
}

/** Faint drafting lines, repeated by the game. */
export const blueprintGrid = (x: Length = 0, y: Length = 0, w: Length = "100%", h: Length = "100%", layer = 0): UiControl =>
  ({ ...image(blueprintTexture("grid"), x, y, w, h, layer), tiled: true });

/** Gives every dialog in a layer the paper's lines. */
export function blueprintDialogs(root: UiControl) {
  const controls = root.controls;
  const at = controls?.findIndex(group => group.frame?.texture === "textures/tzgq/start_canvas") ?? -1;
  if (controls && at >= 0 && !controls.some(group => group.paper_grid)) {
    const inside = "100% - 2px";
    // The reel fades into the plain panel at both ends, so there the lines lie over it. The parts meet on a line.
    const parts: Record<string, UiControl>[] = controls.some(group => group.reel) ? [
      { paper_grid: blueprintGrid(1, 1, inside, 28, 1) },
      { paper_grid_reel: blueprintGrid(1, 29, inside, 36, 12) },
      { paper_grid_below: blueprintGrid(1, 65, inside, "100% - 66px", 1) },
    ] : [{ paper_grid: blueprintGrid(1, 1, inside, inside) }];
    // The backing of the reel covers the whole dialog, so the lines come after it.
    controls.splice(Math.max(at, controls.findIndex(group => group.reel_bg)) + 1, 0, ...parts);
  }
  for (const group of controls ?? []) for (const control of Object.values(group)) blueprintDialogs(control);
}

/** The n-th tool from the top; the first one is above the divider. */
export const toolY = (index: number) => index ? BLUEPRINT_HEAD + 1 + (index - 1) * BLUEPRINT_TOOL : 0;
/** Everything in a tool is centred beside the divider. The close button hangs a little lower in its taller cell. */
export const toolIconY = (name: BlueprintTool | "reroll") => name === "close" ? 7 : 3;
export const toolIcon = (name: BlueprintTool | "reroll"): UiControl => name === "reroll"
  ? image("textures/ui/refresh_hover", 4, 4.5, 12, 9, 7) : image(blueprintTexture(`tool_${name}`), 4, toolIconY(name), 12, 12, 7);

/** Computers show a tool's name beside it while the pointer is over it. */
export function toolHighlight(content: Record<string, UiControl>[], lift = 0, iconY = 3): UiControl {
  return {
    type: "collection_panel", collection_name: "container_items", anchor_from: "top_left", anchor_to: "top_left",
    offset: [-2, 0], size: [1, 1], allow_clipping: false, controls: [
      { surface: image("textures/ui/aimassist_block_highlight", 4, iconY - 2, 16, 16, 0) },
      // Above the icon and the quests beside the tools.
      ...content.map(group => Object.fromEntries(Object.entries(group).map(([name, control]) => [name, {
        ...control, layer: (control.layer ?? 0) + 25, offset: [control.offset?.[0] ?? 0, Number(control.offset?.[1] ?? 0) - lift] as [number, number],
      }]))),
    ],
  };
}
/** The height is given: beside a tool the game would measure the name in a column too narrow for it, as two lines. */
export const toolName = (key: string) =>
  tooltipContents([{ name: { type: "label", text: key, localize: true, allow_clipping: false, size: ["default", 10] } }], "top_right");
