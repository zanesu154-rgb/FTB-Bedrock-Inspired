import { completionToastEnabled } from "../generated/settings.js";
import { toastIcons } from "../generated/toastIcons.js";

export const TOAST_PREFIX = "tzgq.t.";
export const TOAST_ICON_FIELD_LEN = 150;
export const TOAST_DEFAULT_ICON = "textures/items/book_enchanted";
export const TOAST_COOLDOWN_MS = 1500;
export const TOAST_SOUND = "random.toast";

// Matches WUPO MS_BP/scripts/core/toast.js:25,42-51 — per-(player, key) 1500ms debounce, no global throttle or queue.
const lastToastTime = new Map();

export function padToastIcon(iconPath) {
  const clean = typeof iconPath === "string" && iconPath.length ? iconPath : TOAST_DEFAULT_ICON;
  if (clean.length >= TOAST_ICON_FIELD_LEN) return clean.slice(0, TOAST_ICON_FIELD_LEN);
  return clean + "$".repeat(TOAST_ICON_FIELD_LEN - clean.length);
}

export function buildToastMessage(iconPath, titleKey) {
  return {
    rawtext: [
      { text: `${TOAST_PREFIX}${padToastIcon(iconPath)}` },
      { translate: titleKey },
    ],
  };
}

export function enqueueQuestToast(player, campaign, quest) {
  if (!completionToastEnabled || !player?.isValid || !campaign || !quest) return false;
  const key = `${campaign.id}/${quest.id}`;
  const now = Date.now();
  let map = lastToastTime.get(player.id);
  if (!map) {
    map = {};
    lastToastTime.set(player.id, map);
  }
  if (now - (map[key] || 0) < TOAST_COOLDOWN_MS) return false;
  map[key] = now;

  const icon = (typeof toastIcons !== "undefined" && toastIcons?.[key]) || TOAST_DEFAULT_ICON;
  try {
    player.sendMessage(buildToastMessage(icon, quest.titleKey));
    try {
      player.playSound?.(TOAST_SOUND);
    } catch {
      // Ignore if sound id is unavailable on client/mock.
    }
    return true;
  } catch (error) {
    console.warn(`[TZGQ] Toast send failed: ${error}`);
    return false;
  }
}

export function clearToastQueue(playerId) {
  lastToastTime.delete(playerId);
}
