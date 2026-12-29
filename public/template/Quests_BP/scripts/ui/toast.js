import { EntityTypes, ItemTypes, system, world } from "@minecraft/server";
import { completionToastEnabled, toastMaxVisible, toastStyle } from "../generated/settings.js";
import { toastIcons, toastIds } from "../generated/toastIcons.js";
import { questVisibility, scopeFor } from "../progress/store.js";

export const TOAST_DEFAULT_ICON = "textures/items/book_enchanted";
export const TOAST_COOLDOWN_MS = 1500;
export const TOAST_SOUND = "random.orb";

// WUPO protocol constants (verified against WUPOV1.8.81 MS_BP/scripts/core/toast.js).
export const WUPO_PREFIX = "toast.";
export const WUPO_ICON_LEN = 150;
export const WUPO_BG_LEN = 50;
export const WUPO_DEFAULT_BG = "textures/ui/questbook/toast_task";
export const WUPO_PROBE_ITEMS = ["ms:book_of_knowledge", "ms:gongfa_scroll", "ms:elixir_chenlusui"];

// BedrockAdvancements protocol constants (title-channel CUSTOMHUD:ba_toast:, ~442 chars, unchanged).
export const BA_PREFIX = "CUSTOMHUD:ba_toast:";
export const BA_CATEGORY = "tzgq_quest";
export const BA_CATEGORY_LEN = 20;
export const BA_TITLE_LEN = 200;
export const BA_ICON_LEN = 200;
export const BA_PAD_CHAR = "$";
export const BA_STAY_TICKS = 80;
export const BA_OUT_TICKS = 15;
export const BA_PROBE_ITEMS = ["ba:advancement_book", "ba:book_of_advancements", "ba:advancements_book", "ba:book"];

// BTB built-in protocol constants (title-channel CUSTOMHUD:tzgq_toast:[s]/[h], 1..5 slots × 71 + 24 <= 379 chars).
export const CUSTOMHUD_BUSY_EVENT = "customhud:busy";
export const BTB_TOAST_PREFIX = "CUSTOMHUD:tzgq_toast:";
export const BTB_SHOW_PREFIX = "CUSTOMHUD:tzgq_toast:[s]";
export const BTB_HIDE_PAYLOAD = "CUSTOMHUD:tzgq_toast:[h]";
export const BTB_SLOT_ID_LEN = 5; // "q0001"
export const BTB_SLOT_TAGS = ["A", "B", "C", "D", "E"]; // letters: JSON UI treats digit-leading strings as numbers
// Per-slot state letter (second char of each slot): i = slide in, h = hold, o = slide out, u = move up one slot.
export const BTB_STATE_IN = "i";
export const BTB_STATE_HOLD = "h";
export const BTB_STATE_OUT = "o";
export const BTB_STATE_UP = "u";
export const BTB_ANIM_TICKS = 10; // 0.5 s slide in / out / up
export const BTB_SLOT_ICON_LEN = 64;
export const BTB_DEFAULT_MAX_SLOTS = 5;
export const BTB_MAX_SLOTS = BTB_DEFAULT_MAX_SLOTS;
export const BTB_TOAST_DURATION_TICKS = 90;
export const BTB_SHOW_TITLE_TICKS = 10;
export const BTB_HIDE_TITLE_TICKS = 2;

export function resolveBtbMaxSlots() {
  const n = typeof toastMaxVisible === "number" && Number.isFinite(toastMaxVisible)
    ? Math.round(toastMaxVisible)
    : BTB_DEFAULT_MAX_SLOTS;
  return Math.min(BTB_SLOT_TAGS.length, Math.max(1, n));
}

const lastToastTime = new Map();
const teamToastOnce = new Set();
const TEAM_TOAST_ONCE_LIMIT = 512;

function rememberTeamToast(dedupe) {
  if (teamToastOnce.has(dedupe)) return false;
  if (teamToastOnce.size >= TEAM_TOAST_ONCE_LIMIT) {
    const drop = Math.ceil(teamToastOnce.size / 2);
    let removed = 0;
    for (const key of teamToastOnce) {
      teamToastOnce.delete(key);
      if (++removed >= drop) break;
    }
  }
  teamToastOnce.add(dedupe);
  return true;
}
const btbStates = new Map();
const baQueues = new Map();
const busyUntilTick = new Map();
const selfBusySent = new Map();
let detectedAdapter = null;

export function padField(str, len, ch = "$") {
  const clean = typeof str === "string" ? str : "";
  if (clean.length >= len) return clean.slice(0, len);
  return clean + ch.repeat(len - clean.length);
}

export function buildWupoMessage(iconPath, titleKey, headingKey = "tzgq.ui.toast_complete") {
  const icon = iconPath || TOAST_DEFAULT_ICON;
  // WUPO text label (MS_RP/ui/hud_screen.json:4349-4361) has max_size [124, 28], font_scale_factor 0.9, line_padding 1,
  // comfortably fitting 2 lines (~19px).
  return {
    rawtext: [
      { text: `${WUPO_PREFIX}${padField(icon, WUPO_ICON_LEN, "$")}` },
      { text: padField(WUPO_DEFAULT_BG, WUPO_BG_LEN, "$") },
      { text: "§e" },
      { translate: headingKey },
      { text: "§r\n" },
      { translate: titleKey },
    ],
  };
}

export function buildBaPayload(state, iconPath, titleKey) {
  const icon = iconPath || TOAST_DEFAULT_ICON;
  return (
    `${BA_PREFIX}${state}` +
    `${padField(BA_CATEGORY, BA_CATEGORY_LEN, BA_PAD_CHAR)}` +
    `${padField(titleKey, BA_TITLE_LEN, BA_PAD_CHAR)}` +
    `${padField(icon, BA_ICON_LEN, BA_PAD_CHAR)}`
  );
}

export function buildBtbPayload(slots, maxSlots = resolveBtbMaxSlots()) {
  if (!slots || !slots.length) return BTB_HIDE_PAYLOAD;
  let out = BTB_SHOW_PREFIX;
  for (let i = 0; i < maxSlots; i++) {
    const entry = slots[i];
    if (entry && entry.toastId) {
      const icon = entry.icon || TOAST_DEFAULT_ICON;
      out += `${BTB_SLOT_TAGS[i]}${entry.letter || BTB_STATE_HOLD}${padField(entry.toastId, BTB_SLOT_ID_LEN, "$")}${padField(icon, BTB_SLOT_ICON_LEN, "$")}`;
    } else {
      out += `${BTB_SLOT_TAGS[i]}${BTB_STATE_HOLD}${"$".repeat(BTB_SLOT_ID_LEN + BTB_SLOT_ICON_LEN)}`;
    }
  }
  return out/*@edit*/ + (slots.find(entry => entry?.title)?.title ?? "")/*@end*/;
}

function hasItem(id) {
  try {
    return Boolean(ItemTypes?.get?.(id));
  } catch {
    return false;
  }
}

function hasNamespacePrefix(prefix) {
  try {
    if (typeof ItemTypes?.getAll === "function") {
      for (const item of ItemTypes.getAll()) {
        if (typeof item?.id === "string" && item.id.startsWith(prefix)) return true;
      }
    }
  } catch {
    // Ignore if ItemTypes.getAll is unavailable.
  }
  try {
    if (typeof EntityTypes?.getAll === "function") {
      for (const entity of EntityTypes.getAll()) {
        if (typeof entity?.id === "string" && entity.id.startsWith(prefix)) return true;
      }
    }
  } catch {
    // Ignore if EntityTypes.getAll is unavailable.
  }
  return false;
}

export function detectToastAdapter() {
  if (detectedAdapter !== null) return detectedAdapter;
  if (WUPO_PROBE_ITEMS.some(hasItem)) {
    detectedAdapter = "wupo";
    return detectedAdapter;
  }
  if (BA_PROBE_ITEMS.some(hasItem) || hasNamespacePrefix("ba:")) {
    detectedAdapter = "ba";
    return detectedAdapter;
  }
  detectedAdapter = "btb";
  return detectedAdapter;
}

export function initToastAdapter() {
  return detectToastAdapter();
}

export function resetToastAdapterCache() {
  detectedAdapter = null;
}

export function resolveToastAdapter() {
  const configured = typeof toastStyle === "string" ? toastStyle : "auto";
  if (configured === "wupo" || configured === "ba" || configured === "btb") return configured;
  return detectToastAdapter();
}

// Configured sounds belong to the player who committed the transition, never
// the toast queue (which can fan out to teammates or retry much later).
export function playQuestSound(player, ref) {
  if (!ref?.id || ref.source === "silent") return;
  const { volume = 1, pitch = 1 } = ref;
  if (!Number.isFinite(volume) || volume <= 0 || !Number.isFinite(pitch) || pitch <= 0) return;
  try {
    const event = ref.source === "vanilla" ? ref.id : `tzgq.sound.${ref.id}`;
    if (player?.isValid) player.playSound(event, { volume, pitch });
  } catch { /* Disconnection and client audio errors must not interrupt progress. */ }
}

function playToastSound(player) {
  try {
    player.playSound?.(TOAST_SOUND);
  } catch {
    // Ignore if sound id is unavailable on client/mock.
  }
}

function clearTimer(handle) {
  if (handle === null || handle === undefined) return;
  try {
    system?.clearRun?.(handle);
  } catch {
    // Ignore in test mocks without clearRun.
  }
}

function sendWupoToast(player, entry) {
  if (typeof player.sendMessage !== "function") return false;
  try {
    player.sendMessage(buildWupoMessage(entry.icon, entry.titleKey, entry.headingKey));
    if (!entry.muteSound) playToastSound(player);
    return true;
  } catch (error) {
    console.warn(`[TZGQ] WUPO toast adapter failed: ${error}`);
    return false;
  }
}

function runBaNext(player, state) {
  if (!state.items.length || !player?.isValid) {
    state.active = false;
    state.timers = [];
    if (!state.items.length) baQueues.delete(player.id);
    return true;
  }
  const entry = state.items.shift();
  state.active = true;
  try {
    player.onScreenDisplay.setTitle(buildBaPayload("[i]", entry.icon, entry.titleKey), {
      fadeInDuration: 0,
      stayDuration: BA_STAY_TICKS + BA_OUT_TICKS + 10,
      fadeOutDuration: 0,
    });
    if (!entry.muteSound) playToastSound(player);
  } catch (error) {
    console.warn(`[TZGQ] BedrockAdvancements toast adapter failed: ${error}`);
    state.active = false;
    baQueues.delete(player.id);
    return false;
  }

  if (typeof system?.runTimeout === "function") {
    const tOut = system.runTimeout(() => {
      if (!player?.isValid) return;
      try {
        player.onScreenDisplay.setTitle(buildBaPayload("[o]", entry.icon, entry.titleKey), {
          fadeInDuration: 0,
          stayDuration: BA_OUT_TICKS + 5,
          fadeOutDuration: 0,
        });
      } catch {
        // Ignore transient display errors during slide-out.
      }
    }, BA_STAY_TICKS);
    const tHide = system.runTimeout(() => {
      if (!player?.isValid) {
        baQueues.delete(player.id);
        return;
      }
      try {
        player.onScreenDisplay.setTitle(buildBaPayload("[h]", entry.icon, entry.titleKey), {
          fadeInDuration: 0,
          stayDuration: 1,
          fadeOutDuration: 0,
        });
      } catch {
        // Ignore transient display errors during hide.
      }
      runBaNext(player, state);
    }, BA_STAY_TICKS + BA_OUT_TICKS);
    state.timers = [tOut, tHide];
  } else {
    state.active = false;
  }
  return true;
}

function sendBaToast(player, entry) {
  if (typeof player.onScreenDisplay?.setTitle !== "function") return false;
  let state = baQueues.get(player.id);
  if (!state) {
    state = { active: false, items: [], timers: [] };
    baQueues.set(player.id, state);
  }
  state.items.push(entry);
  if (state.active) return true;
  return runBaNext(player, state);
}

function emitCustomHudBusy(playerId, ticks) {
  const payload = `${playerId} ${ticks}`;
  selfBusySent.set(playerId, { payload, tick: system?.currentTick ?? 0 });
  try {
    system?.sendScriptEvent?.(CUSTOMHUD_BUSY_EVENT, payload);
  } catch {
    // Ignore if sendScriptEvent is unavailable in mock.
  }
}

function scheduleBtbDefer(player, state, delayTicks, playSound) {
  clearTimer(state.deferTimer);
  state.deferTimer = null;
  if (playSound) state.deferSound = true;
  if (typeof system?.runTimeout !== "function") return;
  state.deferTimer = system.runTimeout(() => {
    state.deferTimer = null;
    if (!player?.isValid) {
      btbStates.delete(player.id);
      return;
    }
    const shouldPlay = Boolean(state.deferSound);
    state.deferSound = false;
    dispatchBtbTitle(player, state, shouldPlay);
    if (!state.active.length && !state.deferTimer) btbStates.delete(player.id);
  }, Math.max(1, delayTicks));
}

function btbStayTicks(state) {
  if (!state.active.length) return BTB_HIDE_TITLE_TICKS;
  const nowTick = system?.currentTick ?? 0;
  let last = nowTick;
  for (const item of state.active) last = Math.max(last, item.expireAt);
  // Keep the title (and thus the factory-created stack) alive until the last toast has slid out.
  return Math.max(BTB_SHOW_TITLE_TICKS, last - nowTick + BTB_ANIM_TICKS + 4);
}

function dispatchBtbTitle(player, state, playSound = false) {
  const nowTick = system?.currentTick ?? 0;
  const until = busyUntilTick.get(player.id) ?? 0;
  if (nowTick < until && typeof system?.runTimeout === "function") {
    scheduleBtbDefer(player, state, until - nowTick, playSound);
    return true;
  }
  const stayDuration = btbStayTicks(state);
  emitCustomHudBusy(player.id, stayDuration);
  player.onScreenDisplay.setTitle(buildBtbPayload(state.active), {
    fadeInDuration: 0,
    stayDuration,
    fadeOutDuration: 0,
  });
  // After a real send, slots from earlier ticks hold; slots added in this exact tick keep "i" so batch completions all slide in.
  for (const item of state.active) {
    if (item.leaving) item.letter = BTB_STATE_OUT;
    else if (item.addedTick !== nowTick) item.letter = BTB_STATE_HOLD;
  }
  if (playSound) playToastSound(player);
  return true;
}

export function handleCustomHudBusy(message) {
  if (typeof message !== "string") return false;
  const parts = message.trim().split(/\s+/);
  if (parts.length < 2) return false;
  const playerId = parts[0];
  const ticks = Number(parts[1]);
  if (!playerId || !Number.isFinite(ticks) || ticks <= 0) return false;
  const nowTick = system?.currentTick ?? 0;
  const sent = selfBusySent.get(playerId);
  if (sent && sent.payload === `${playerId} ${parts[1]}` && Math.abs(nowTick - sent.tick) <= 1) {
    return false;
  }
  const until = Math.max(busyUntilTick.get(playerId) ?? 0, nowTick + Math.ceil(ticks));
  busyUntilTick.set(playerId, until);
  const state = btbStates.get(playerId);
  if (state?.player?.isValid && state.active.length) {
    scheduleBtbDefer(state.player, state, until - nowTick, false);
  }
  return true;
}

function scheduleBtbExpiry(player, state) {
  clearTimer(state.timer);
  state.timer = null;
  if (!state.active.length || typeof system?.runTimeout !== "function") return;
  const nowTick = system.currentTick ?? 0;
  // Next event: a leaving item finishes its slide-out, or the earliest non-leaving item expires.
  let at = Infinity;
  for (const item of state.active) {
    const t = item.leaving ? item.leaveAt + BTB_ANIM_TICKS : item.expireAt;
    if (t < at) at = t;
  }
  state.timer = system.runTimeout(() => {
    state.timer = null;
    if (!player?.isValid) {
      btbStates.delete(player.id);
      return;
    }
    const tick = system.currentTick ?? 0;
    let changed = false;
    // 1) Leaving items that finished sliding out are removed; the rest shift up / queued ones slide in.
    if (state.active.some(item => item.leaving && tick >= item.leaveAt + BTB_ANIM_TICKS)) {
      const before = state.active.map(item => item);
      state.active = state.active.filter(item => !(item.leaving && tick >= item.leaveAt + BTB_ANIM_TICKS));
      state.active.forEach((item, index) => {
        if (before.indexOf(item) > index) item.letter = BTB_STATE_UP;
      });
      let promoted = false;
      while (state.active.length < resolveBtbMaxSlots() && state.queue.length > 0) {
        const next = state.queue.shift();
        state.active.push({ ...next, addedTick: tick, expireAt: tick + BTB_TOAST_DURATION_TICKS, letter: BTB_STATE_IN });
        if (!next.muteSound) promoted = true;
      }
      try {
        dispatchBtbTitle(player, state, promoted);
      } catch {
        // Ignore transient title errors.
      }
      changed = true;
    }
    // 2) Items whose display time is over start sliding out.
    // (If slots just shifted this tick, the next expiry is picked up on the next tick so the 'u' title is not overwritten.)
    const expiring = changed ? [] : state.active.filter(item => !item.leaving && item.expireAt <= tick);
    if (expiring.length) {
      for (const item of state.active) if (!item.leaving) item.letter = BTB_STATE_HOLD;
      for (const item of expiring) {
        item.leaving = true;
        item.leaveAt = tick;
        item.letter = BTB_STATE_OUT;
      }
      try {
        dispatchBtbTitle(player, state, false);
      } catch {
        // Ignore transient title errors.
      }
      changed = true;
    }
    if (!state.active.length) {
      if (!changed) {
        try { dispatchBtbTitle(player, state, false); } catch { /* ignore */ }
      }
      if (!state.deferTimer) btbStates.delete(player.id);
      return;
    }
    scheduleBtbExpiry(player, state);
  }, Math.max(1, at - nowTick));
}

function sendBtbToast(player, entry) {
  if (typeof player.onScreenDisplay?.setTitle !== "function") return false;
  let state = btbStates.get(player.id);
// @edit-begin
  // The message has room for one name that is not in the language files, so the next one waits.
  if (entry.title && [...state?.active ?? [], ...state?.queue ?? []].some(item => item.title)) {
    system.runTimeout(() => { if (player.isValid) sendBtbToast(player, entry); }, 10);
    return true;
  }
// @edit-end
  if (!state) {
    state = { player, active: [], queue: [], timer: null, deferTimer: null, deferSound: false };
    btbStates.set(player.id, state);
  } else {
    state.player = player;
  }
  if (state.active.length >= resolveBtbMaxSlots()) {
    state.queue.push(entry);
    return true;
  }
  const nowTick = system?.currentTick ?? 0;
  for (const item of state.active) {
    if (!item.leaving && item.addedTick !== nowTick) item.letter = BTB_STATE_HOLD;
  }
  state.active.push({ ...entry, addedTick: nowTick, expireAt: nowTick + BTB_TOAST_DURATION_TICKS, letter: BTB_STATE_IN });
  try {
    dispatchBtbTitle(player, state, !entry.muteSound);
  } catch (error) {
    state.active.pop();
    console.warn(`[TZGQ] BTB toast adapter failed: ${error}`);
    return false;
  }
  scheduleBtbExpiry(player, state);
  return true;
}

/** `bounty`: BedrockAdvancements has one first line for the whole book, which says a quest was completed, so bounties keep the toast of BTB there. */
export function notify(player, { icon, titleKey, toastId, headingKey, muteSound = false, bounty = false/*@edit*/, title/*@end*/ }) {
  if (!player?.isValid || !titleKey) return false;
  const entry = {
    icon: icon || TOAST_DEFAULT_ICON,
    titleKey,
    headingKey, muteSound,/*@edit*/ title,/*@end*/
    toastId: typeof toastId === "string" && toastId.length ? toastId : "q0001",
  };
  const adapter = resolveToastAdapter();
  if (adapter === "wupo") {
    if (sendWupoToast(player, entry)) return true;
    return sendBtbToast(player, entry);
  }
  if (adapter === "ba" && !bounty) {
    if (sendBaToast(player, entry)) return true;
    return sendBtbToast(player, entry);
  }
  return sendBtbToast(player, entry);
}

function chapterAllowsToast(campaign, quest) {
  const chapter = campaign.chapters?.find(entry => entry.id === quest.chapterId);
  const mode = chapter?.completionToast;
  if (mode === "off") return false;
  if (mode === "on") return true;
  return completionToastEnabled !== false;
}

function pageForQuest(campaign, quest) {
  const chapter = campaign.chapters?.find(entry => entry.id === quest.chapterId);
  return chapter?.pages?.find(entry => entry.id === quest.pageId);
}

// Secret quests reveal on completion and use the real icon and title.
// Hidden quests stay silent when the book would still hide them after completion
// (the complete→visible shortcut in questVisibility does not apply to this check).
function visibleAfterComplete(campaign, quest, snapshot) {
  if (!snapshot || typeof questVisibility !== "function") return true;
  const own = quest.visibility ?? "visible";
  if (own === "secret") return true;
  const page = pageForQuest(campaign, quest);
  if (own === "hidden") {
    const masked = {
      complete: (id) => id === quest.id ? false : snapshot.complete(id),
      unlocked: (id) => snapshot.unlocked(id),
      campaign: snapshot.campaign ?? campaign,
    };
    return questVisibility(quest, masked, page) !== "hidden";
  }
  return questVisibility(quest, snapshot, page) !== "hidden";
}

function deliverQuestToast(player, campaign, quest) {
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
  const toastId = (typeof toastIds !== "undefined" && toastIds?.[key]) || "q0001";
// @edit-begin
  // "e" instead of "q": the name comes with the message.
  if (quest.edited?.title && !quest.toast?.nameKey) {
    return notify(player, { icon, titleKey: quest.titleKey, headingKey: quest.toast?.headingKey, toastId: "e" + toastId.slice(1), title: [...quest.titleKey].slice(0, 40).join(""),
      muteSound: !!(campaign.sounds?.questComplete || quest.completionSound) });
  }
// @edit-end
  return notify(player, { icon, titleKey: quest.toast?.nameKey ?? quest.titleKey, headingKey: quest.toast?.headingKey, toastId, muteSound: !!(campaign.sounds?.questComplete || quest.completionSound) });
}

function teamRecipients(player, campaign, quest, snapshot) {
  if (campaign.progressMode !== "team" || typeof scopeFor !== "function") return [player];
  let mine;
  try {
    mine = scopeFor(player, campaign);
  } catch {
    return [player];
  }
  if (!mine?.id) return [];
  const record = snapshot?.record?.(quest.id);
  const stamp = record && Number.isFinite(record.revision) ? record.revision : 0;
  const dedupe = `${campaign.id}/${mine.id}/${quest.id}/${stamp}`;
  if (!rememberTeamToast(dedupe)) return [];
  const online = typeof world?.getAllPlayers === "function" ? world.getAllPlayers() : [player];
  const recipients = [];
  for (const candidate of online) {
    if (!candidate?.isValid) continue;
    try {
      const scope = candidate.id === player.id ? mine : scopeFor(candidate, campaign);
      if (scope?.id === mine.id) recipients.push(candidate);
    } catch {
      // Missing membership or team metadata: that player is not on this team.
    }
  }
  return recipients;
}

export function enqueueQuestToast(player, campaign, quest, snapshot) {
  if (!player?.isValid || !campaign || !quest) return false;
  if (!chapterAllowsToast(campaign, quest)) return false;
  if (!visibleAfterComplete(campaign, quest, snapshot)) return false;
  const recipients = teamRecipients(player, campaign, quest, snapshot);
  let sent = false;
  for (const target of recipients) {
    if (deliverQuestToast(target, campaign, quest)) sent = true;
  }
  return sent;
}

export function clearToastQueue(playerId) {
  lastToastTime.delete(playerId);
  busyUntilTick.delete(playerId);
  selfBusySent.delete(playerId);
  const btb = btbStates.get(playerId);
  if (btb) {
    clearTimer(btb.timer);
    clearTimer(btb.deferTimer);
    btbStates.delete(playerId);
  }
  const ba = baQueues.get(playerId);
  if (ba) {
    for (const handle of ba.timers) clearTimer(handle);
    baQueues.delete(playerId);
  }
}
