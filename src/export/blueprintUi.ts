import { BLUEPRINT_HEAD, BLUEPRINT_SIDE, BLUEPRINT_TOOLS, blueprintTexture, type BlueprintTool } from "../skin/blueprint";
import { btbTexture } from "../skin/btb";
import { tooltipContents } from "./detailUi";
import type { UiControl } from "./jsonUi";

type Length = number | string;
const image = (texture: string, x: Length, y: Length, w: Length, h: Length, layer: number, anchor = "top_left"): UiControl => ({
  type: "image", texture, layer, keep_ratio: false, offset: [x, y], size: [w, h], anchor_from: anchor, anchor_to: anchor,
});
const line = (x: Length, y: Length, w: Length, h: Length, anchor = "top_left", layer = 2) =>
  image(blueprintTexture("line"), x, y, w, h, layer, anchor);

/** The two columns with their dividers. A book of a fixed size is outlined; a full-screen one ends at the screen. */
export function blueprintColumns(full: boolean): Record<string, UiControl>[] {
  return [
    { side_chapters: image(blueprintTexture("side"), 0, 0, BLUEPRINT_SIDE, "100%", 1) },
    { side_chapters_line: line(BLUEPRINT_SIDE - 1, 0, 1, "100%") },
    { side_head_line: line(0, BLUEPRINT_HEAD, BLUEPRINT_SIDE, 1) },
    { side_tools: image(blueprintTexture("side"), 0, 0, BLUEPRINT_TOOLS, "100%", 1, "top_right") },
    { side_tools_line: line(1 - BLUEPRINT_TOOLS, 0, 1, "100%", "top_right") },
    { side_close_line: line(0, BLUEPRINT_HEAD, BLUEPRINT_TOOLS, 1, "top_right") },
    ...(full ? [] : [
      { outline_top: line(0, 0, "100%", 1, "top_left", 4) },
      { outline_bottom: line(0, 0, "100%", 1, "bottom_left", 4) },
      { outline_left: line(0, 0, 1, "100%", "top_left", 4) },
      { outline_right: line(0, 0, 1, "100%", "top_right", 4) },
    ]),
  ];
}

/** The paper goes on under the divider beside the tools, so no gap can show between them. */
export const blueprintCanvas = (full: boolean, width: number, height: number): UiControl => image(blueprintTexture("canvas"), BLUEPRINT_SIDE, 0,
  full ? `100% - ${BLUEPRINT_SIDE + BLUEPRINT_TOOLS - 1}px` : width + 1, full ? "100%" : height, 0);

/** Faint drafting lines, repeated by the game. */
export const blueprintGrid = (x: Length = 0, y: Length = 0, w: Length = "100%", h: Length = "100%"): UiControl =>
  ({ ...image(blueprintTexture("grid"), x, y, w, h, 0), tiled: true });

/** The n-th tool from the top; the first one is above the divider. */
export const toolY = (index: number) => index ? BLUEPRINT_HEAD + 1 + (index - 1) * BLUEPRINT_TOOLS : 0;
export const toolIcon = (name: BlueprintTool): UiControl => image(blueprintTexture(`tool_${name}`), 3, 3, 12, 12, 7);

/** Computers show a tool's name beside it while the pointer is over it. */
export function toolHighlight(content: Record<string, UiControl>[], lift = 0): UiControl {
  return {
    type: "collection_panel", collection_name: "container_items", anchor_from: "top_left", anchor_to: "top_left",
    offset: [-2, 0], size: [1, 1], allow_clipping: false, controls: [
      { surface: image(btbTexture("btn_hover"), 3, 0, BLUEPRINT_TOOLS - 1, BLUEPRINT_TOOLS, 0) },
      // Above the icon and the quests beside the tools.
      ...content.map(group => Object.fromEntries(Object.entries(group).map(([name, control]) => [name, {
        ...control, layer: (control.layer ?? 0) + 25, offset: [control.offset?.[0] ?? 0, Number(control.offset?.[1] ?? 0) - lift] as [number, number],
      }]))),
    ],
  };
}
export const toolName = (key: string) =>
  tooltipContents([{ name: { type: "label", text: key, localize: true, allow_clipping: false } }], "top_right");
