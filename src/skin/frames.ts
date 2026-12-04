import { FRAME_PREFIX, type QuestState } from "../export/contract";
import { shapes, type Shape } from "../schema/quest";

export type SkinId = "prototype" | "adrift";

export function visualFrameShape(skin: SkinId, shape: Shape): Shape {
  if (skin === "adrift" && shape === "normal") return "circle";
  if (skin === "adrift" && shape === "milestone") return "star";
  return shape;
}

export function resolveFrame(skin: SkinId, shape: Shape, state: QuestState): string | undefined {
  if (!shapes.includes(shape)) return undefined;
  const frame = visualFrameShape(skin, shape);
  const phase = state === "claimable" ? "active" : state;
  if (frame === "normal" || frame === "milestone") {
    return `${TEMPLATE_TEXTURES}${FRAME_PREFIX}${frame}_${phase}.png`;
  }
  // Both skins use the stock frames for the four standard shapes.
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
