import { FRAME_PREFIX, type QuestState } from "../export/contract";
import { normalizeShape } from "../schema/quest";

export const skinIds = ["prototype", "adrift", "btb", "journal", "blueprint"] as const;
export type SkinId = typeof skinIds[number];
/** Dark flat panels on a data root that covers the whole screen. */
export const darkSkin = (skin: SkinId) => skin === "btb" || skin === "blueprint";

export function visualFrameShape(_skin: SkinId, shape: string) {
  return normalizeShape(shape);
}

export function resolveFrame(skin: SkinId, shape: string, state: QuestState): string {
  const frame = visualFrameShape(skin, shape);
  if (frame === "diamond" || state === "claimable") return `${TEMPLATE_TEXTURES}${FRAME_PREFIX}${frame}_${state}.png`;
  const phase = state;
  // The skins use the stock frames for the circle and square frames.
  const fileState = phase === "active" ? "uncomplete" : phase;
  return `skin/quests/background_${fileState}_${frame}.png`;
}

export const PANEL_TEXTURES = {
  shell: "start_shell",
  sidebar: "start_sidebar",
  canvas: "start_canvas",
  hover: "start_hover",
  close: "start_close",
  claimable: "start_badge_claimable",
  complete: "start_badge_complete",
} as const;

// start_canvas.png (18x33, 1:1) visible left/right border width in UI pixels; distinct from nineslice_size [8, 23, 8, 8].
export const START_CANVAS_BORDER = 3;

export const TEMPLATE_TEXTURES = "template/Quests_RP/textures/tzgq/";

export function resolvePanelTexture(part: keyof typeof PANEL_TEXTURES) {
  return `${TEMPLATE_TEXTURES}${PANEL_TEXTURES[part]}.png`;
}

export function resolveStateIcon(icon: string, state: QuestState) {
  const name = `${icon}_${state}.png`;
  return { name, local: `${TEMPLATE_TEXTURES}${name}` };
}

export function resolveChapterBackground() {
  return "skin/quests/chapter_view_background.png";
}

export function resolveNodeHover(skin: SkinId, shape: string) {
  return `${TEMPLATE_TEXTURES}start_hover_${visualFrameShape(skin, shape)}.png`;
}
