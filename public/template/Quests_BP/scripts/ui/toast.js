import { system, world } from "@minecraft/server";
import { completionToastEnabled } from "../generated/settings.js";
import { toastIcons } from "../generated/toastIcons.js";

export const TOAST_PREFIX = "tzgq.t.";
export const TOAST_ICON_FIELD_LEN = 150;
export const TOAST_DEFAULT_ICON = "textures/items/book_enchanted";
export const TOAST_INTERVAL_TICKS = 60;
export const TOAST_SOUND = "random.toast";

const queues = new Map();
const lastSentTick = new Map();
let started = false;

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

function sendEntry(player, entry) {
  if (!player?.isValid) return false;
  player.sendMessage(buildToastMessage(entry.icon, entry.titleKey));
  try {
    player.playSound?.(TOAST_SOUND);
  } catch {
    // Ignore if sound id is unavailable on client/mock.
  }
  lastSentTick.set(player.id, system.currentTick ?? 0);
  return true;
}

export function enqueueQuestToast(player, campaign, quest) {
  if (!completionToastEnabled || !player?.isValid || !campaign || !quest) return false;
  const key = `${campaign.id}/${quest.id}`;
  let queue = queues.get(player.id);
  if (!queue) {
    queue = [];
    queues.set(player.id, queue);
  }
  if (queue.some(item => item.key === key)) return false;
  const icon = (typeof toastIcons !== "undefined" && toastIcons?.[key]) || TOAST_DEFAULT_ICON;
  const entry = { key, icon, titleKey: quest.titleKey };
  const now = system.currentTick ?? 0;
  const last = lastSentTick.get(player.id);
  if (queue.length === 0 && (last === undefined || now - last >= TOAST_INTERVAL_TICKS)) {
    sendEntry(player, entry);
    return true;
  }
  queue.push(entry);
  return true;
}

export function flushToastQueues() {
  if (!completionToastEnabled || queues.size === 0) return 0;
  const byId = new Map();
  for (const player of world.getAllPlayers?.() ?? []) {
    if (player?.isValid) byId.set(player.id, player);
  }
  const now = system.currentTick ?? 0;
  let sent = 0;
  for (const [playerId, queue] of queues) {
    if (!queue.length) {
      queues.delete(playerId);
      continue;
    }
    const player = byId.get(playerId);
    if (!player) continue;
    const last = lastSentTick.get(playerId);
    if (last !== undefined && now - last < TOAST_INTERVAL_TICKS) continue;
    const next = queue.shift();
    if (next && sendEntry(player, next)) sent++;
    if (!queue.length) queues.delete(playerId);
  }
  return sent;
}

export function clearToastQueue(playerId) {
  queues.delete(playerId);
  lastSentTick.delete(playerId);
}

export function startToastLoop() {
  if (started || typeof system.runInterval !== "function") return;
  started = true;
  system.runInterval(() => {
    try {
      flushToastQueues();
    } catch (error) {
      console.warn(`[TZGQ] Toast loop: ${error}`);
    }
  }, TOAST_INTERVAL_TICKS);
}
