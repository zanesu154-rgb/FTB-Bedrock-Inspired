import { subtractAll } from "./uiExpression";
import { FRAME_PREFIX, type QuestState } from "./contract";

// Mirrored by the behavior pack's chestSlots.js.
const statusCode = { locked: "l", active: "a", claimable: "q", complete: "c" } as const;
export const STATUS_BADGE_PREFIX = "textures/tzgq/status_badge_";
export const STATUS_BADGE_SOURCES = {
  l: "icon_lock", a: "detail_check_incomplete", r: "start_badge_ready",
  q: "start_badge_claimable", c: "start_badge_complete",
} as const;

export const NORMALIZED_HOVER = subtractAll("#hover_text", "'§f'", "'§o'", "'§r'");
const STATUS_BADGE_CODE = `('%.1s' * ${NORMALIZED_HOVER})`;
export const STATUS_BADGE_TEXTURE = `('${STATUS_BADGE_PREFIX}' + ${STATUS_BADGE_CODE})`;
const FRAME_BODY = `(${NORMALIZED_HOVER} - ('%.2s' * ${NORMALIZED_HOVER}))`;
export const NODE_FRAME_TEXTURE = `(${FRAME_BODY} - '|hourglass|')`;

export function nodeStatusSlot(shape: string, state: QuestState, adornment?: "cooldown" | "ready" | "hourglass") {
  if (adornment === "hourglass") return `h|textures/tzgq/${FRAME_PREFIX}${shape}_locked|hourglass|`;
  const code = adornment === "cooldown" ? "t" : adornment === "ready" ? "r" : state === "active" ? "n" : statusCode[state];
  return `${code}|textures/tzgq/${FRAME_PREFIX}${shape}_${state}${adornment ? `_${adornment}` : ""}`;
}

export function modalStatusSlot(state: QuestState, compact: boolean) {
  const code = compact && (state === "locked" || state === "active") ? "n" : statusCode[state];
  return `${code}|${state}|`;
}
