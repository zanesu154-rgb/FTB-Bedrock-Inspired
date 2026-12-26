import { system, world } from "@minecraft/server";
import config from "../config/quests_config.js";
import { collectCount, countInventory } from "../conditions/index.js";
import { conditionState, createProgressSnapshot, key, progressRevision, questVisibility, read, scopeFor, stateFor, write } from "../progress/store.js";
import { tr, ui } from "./session.js";

const MAX_PINS = 3;
const sessions = new Map();
const shownAt = new Map();
/** When this player last saw pinned progress in the action bar, which other hints leave alone. */
export const lastPinMessage = id => shownAt.get(id) ?? -Infinity;
const property = campaign => key("book", "pins", campaign.id);

// Preferences belong to the player even when progress belongs to the world.
function session(player, campaign) {
  if (!sessions.has(player.id)) sessions.set(player.id, new Map());
  const groups = sessions.get(player.id);
  if (!groups.has(campaign.id)) {
    let entries = [];
    try {
      entries = read(player, property(campaign), { entries }, value =>
        Array.isArray(value.entries) && value.entries.length <= MAX_PINS &&
        value.entries.every(pin => typeof pin?.id === "string" && Number.isSafeInteger(pin.cycle))).entries;
    } catch (error) {
      console.warn("[TZGQ] " + error);
    }
    groups.set(campaign.id, { entries, previous: new Map() });
  }
  return groups.get(campaign.id);
}

function save(view, entries) {
  const group = session(view.player, view.campaign);
  write(view.player, property(view.campaign), { version: 1, entries });
  group.entries = entries;
  group.dirty = true;
}

function eligible({ campaign, scope }, quest, snapshot) {
  if (!quest || !snapshot.unlocked(quest.id)) return;
  const page = campaign.chapters.find(ch => ch.id === quest.chapterId)?.pages?.find(p => p.id === quest.pageId);
  if (questVisibility(quest, snapshot, page) !== "visible") return;
  const state = stateFor(scope, campaign, quest, undefined, snapshot);
  if (state === "active" || state === "claimable") return state;
}

function activePins(view, snapshot) {
  const { campaign, player } = view;
  const { entries } = session(player, campaign);
  const rows = [];
  for (const pin of entries) {
    const quest = campaign.questsById.get(pin.id);
    const state = eligible(view, quest, snapshot);
    if (!state) continue;
    const record = snapshot.record(pin.id);
    if (pin.cycle === (record.cycle ?? 0)) rows.push({ pin, quest, record, state });
  }
  if (rows.length !== entries.length) save(view, rows.map(row => row.pin));
  return rows;
}

export function pinStatus(view, quest, snapshot) {
  const rows = activePins(view, snapshot);
  if (rows.some(row => row.quest.id === quest.id)) return "unpin";
  if (eligible(view, quest, snapshot)) return rows.length < MAX_PINS ? "pin" : "pin_limit";
}

export function togglePin(view, quest, snapshot) {
  const status = pinStatus(view, quest, snapshot);
  if (!status) return false;
  if (status === "pin_limit") {
    view.player.sendMessage(ui(status));
    return false;
  }
  const group = session(view.player, view.campaign);
  const entries = group.entries.filter(entry => entry.id !== quest.id);
  if (status === "pin") entries.push({ id: quest.id, cycle: snapshot.record(quest.id).cycle ?? 0 });
  save(view, entries);
  if (status === "pin") group.previous.set(quest.id, pinnedQuests(view, snapshot).find(row => row.quest.id === quest.id));
  else group.previous.delete(quest.id);
  return true;
}

/** [count, goal] of every condition. Collected items are counted in the inventory, once per `bag`. */
export function questCounts(player, quest, record, bag = {}) {
  return quest.conditions.map(entry => {
    const saved = conditionState(record, entry.id);
    const goal = entry.count ?? 1;
    if (!saved.done && entry.type === "collect" && !saved.intent) {
      bag.items ??= countInventory(player);
      return [Math.min(goal, collectCount(bag.items, entry)), goal];
    }
    if (entry.type === "scoreboard") {
      const score = world.scoreboard?.getObjective(entry.objective)?.getScore(player);
      return [score ?? 0, entry.min];
    }
    return [saved.done ? goal : saved.count, goal];
  });
}

export function pinnedQuests(view, snapshot) {
  const bag = {};
  return activePins(view, snapshot).map(({ quest, record, state }) => {
    const counts = questCounts(view.player, quest, record, bag);
    const current = counts.find(([count, target]) => count < target) ?? counts.at(-1);
    return { quest, state, counts, progress: current?.join("/") ?? "" };
  });
}

// Group same-tick changes into one transient vanilla action bar. Persisted pins
// establish a silent baseline on login. No inventory polling on idle ticks.
export function refreshPins(player, campaigns) {
  const changes = [];
  for (const campaign of campaigns.values()) {
    const group = session(player, campaign);
    if (!group.entries.length) continue;
    const scope = scopeFor(player, campaign);
    if (!scope) continue;
    const revision = progressRevision(scope);
    const owner = scope.id + ":" + (scope.revision ?? 0);
    if (group.owner !== undefined && group.owner !== owner) group.previous.clear();
    if (!group.dirty && group.owner === owner && group.revision === revision && !group.scoreboard) continue;
    const rows = pinnedQuests({ player, campaign, scope }, createProgressSnapshot(scope, campaign));
    for (const row of rows) {
      const before = group.previous.get(row.quest.id);
      if (!before || changes.length >= MAX_PINS || config.pinActionBar === false) continue;
      const title = tr(row.quest.titleKey);
      if (row.state === "claimable" && before.state !== row.state) {
        changes.push([ui("pin_ready"), { text: " " }, title]);
      } else if (row.state === "active") {
        const changed = row.counts.find(([value], i) => value !== before.counts[i]?.[0]);
        if (changed) changes.push([title, { text: " " + changed.join("/") }]);
      }
    }
    group.previous = new Map(rows.map(row => [row.quest.id, row]));
    group.scoreboard = rows.some(row => row.quest.conditions.some(entry => entry.type === "scoreboard"));
    group.owner = owner;
    group.revision = revision;
    group.dirty = false;
  }
  if (!changes.length) return;
  player.onScreenDisplay.setActionBar({
    rawtext: changes.flatMap((parts, i) => i ? [{ text: " · " }, ...parts] : parts),
  });
  shownAt.set(player.id, system.currentTick);
}

export function trackPins(campaigns) {
  world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    sessions.delete(playerId);
    shownAt.delete(playerId);
  });
  world.afterEvents.playerInventoryItemChange?.subscribe(({ player }) => {
    for (const group of sessions.get(player.id)?.values() ?? []) group.dirty = true;
  });
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try { refreshPins(player, campaigns); }
      catch (error) { console.warn("[TZGQ] " + error); }
    }
  }, 10);
}
