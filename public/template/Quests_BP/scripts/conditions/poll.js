import { system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { collectCount, completeCondition, countInventory } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor, unlocked } from "../progress/store.js";

export const POLL_INTERVAL_TICKS = 20;
export const MAX_PLAYERS_PER_TICK = 8;
export const MAX_CHECKS_PER_TICK = 64;

const lastCheckedTick = new Map();
const conditionCursor = new Map();
const requestedSignals = new Map();
let playerCursor = 0;

export function clearPollState(playerId) {
  lastCheckedTick.delete(playerId);
  conditionCursor.delete(playerId);
  requestedSignals.delete(playerId);
}

function readPlayerScore(player, objectiveId, cache) {
  if (cache.has(objectiveId)) return cache.get(objectiveId);
  let value;
  try {
    const objective = world.scoreboard?.getObjective(objectiveId);
    if (objective) value = objective.getScore(player);
  } catch {
    value = undefined;
  }
  cache.set(objectiveId, value);
  return value;
}

function readPlayerTag(player, tag, state) {
  if (state.tags === undefined) {
    try {
      state.tags = typeof player.getTags === "function" ? new Set(player.getTags()) : null;
    } catch {
      state.tags = null;
    }
  }
  if (state.tags) return state.tags.has(tag);
  if (state.tagCache.has(tag)) return state.tagCache.get(tag);
  let has = false;
  try {
    has = Boolean(player.hasTag?.(tag));
  } catch {
    has = false;
  }
  state.tagCache.set(tag, has);
  return has;
}

export function pollStep(nowTick = system.currentTick ?? 0) {
  let hasWork = false;
  for (const campaign of campaigns.values()) {
    if (campaign.pollConditions?.length || campaign.scriptEvents?.length) {
      hasWork = true;
      break;
    }
  }
  if (!hasWork) return { playersChecked: 0, checks: 0 };

  const players = world.getAllPlayers?.() ?? [];
  if (!players.length) return { playersChecked: 0, checks: 0 };

  const start = playerCursor % players.length;
  let playersChecked = 0;
  let checks = 0;
  let visited = 0;

  for (let offset = 0; offset < players.length; offset++) {
    if (playersChecked >= MAX_PLAYERS_PER_TICK || checks >= MAX_CHECKS_PER_TICK) break;
    visited = offset + 1;
    const player = players[(start + offset) % players.length];
    if (!player?.isValid) continue;
    const startCursor = conditionCursor.get(player.id) ?? 0;
    const last = lastCheckedTick.get(player.id);
    if (startCursor === 0 && last !== undefined && nowTick - last < POLL_INTERVAL_TICKS) continue;

    playersChecked++;

    let location;
    let dimensionId;
    let inventoryCounts;
    const tagState = { tags: undefined, tagCache: new Map() };
    const scoreCache = new Map();
    const getLocation = () => (location ??= player.location);
    const getDimensionId = () => (dimensionId ??= player.dimension?.id);
    const getInventoryCounts = () => {
      if (inventoryCounts) return inventoryCounts;
      try {
        inventoryCounts = countInventory(player);
      } catch {
        inventoryCounts = new Map();
      }
      return inventoryCounts;
    };

    let cursor = 0;
    let hitBudget = false;

    for (const campaign of campaigns.values()) {
      const polls = campaign.pollConditions;
      const signals = campaign.scriptEvents;
      const totalInCampaign = (polls?.length ?? 0) + (signals?.length ?? 0);
      if (!totalInCampaign) continue;
      if (cursor + totalInCampaign <= startCursor) {
        cursor += totalInCampaign;
        continue;
      }

      let scope;
      try {
        scope = scopeFor(player, campaign);
      } catch {
        cursor += totalInCampaign;
        continue;
      }
      if (!scope) {
        cursor += totalInCampaign;
        continue;
      }
      let snapshot;
      const getSnapshot = () => (snapshot ??= createProgressSnapshot(scope, campaign));

      if (polls?.length) {
        for (const { quest, condition } of polls) {
          if (cursor < startCursor) {
            cursor++;
            continue;
          }
          if (checks >= MAX_CHECKS_PER_TICK) {
            hitBudget = true;
            break;
          }
          cursor++;
          const snap = getSnapshot();
          rollRepeatable(scope, campaign, quest, snap);
          const record = snap.record(quest.id);
          if (record.complete || conditionState(record, condition.id).done || !unlocked(scope, campaign, quest, snap)) {
            continue;
          }
          checks++;
          let matched = false;
          if (condition.type === "reach_height") {
            const loc = getLocation();
            if (loc && Number.isFinite(loc.y)) {
              matched = condition.direction === "above" ? loc.y >= condition.y : loc.y <= condition.y;
            }
          } else if (condition.type === "reach_area") {
            if (getDimensionId() === condition.dimensionId) {
              const loc = getLocation();
              if (loc) {
                const [minX, minY, minZ] = condition.min;
                const [maxX, maxY, maxZ] = condition.max;
                matched = loc.x >= minX && loc.x <= maxX &&
                  loc.y >= minY && loc.y <= maxY &&
                  loc.z >= minZ && loc.z <= maxZ;
              }
            }
          } else if (condition.type === "has_tag") {
            matched = readPlayerTag(player, condition.tag, tagState);
          } else if (condition.type === "scoreboard") {
            const score = readPlayerScore(player, condition.objective, scoreCache);
            matched = typeof score === "number" && Number.isFinite(score) && score >= condition.min;
          } else if (condition.type === "collect" && !condition.consume) {
            matched = collectCount(getInventoryCounts(), condition) >= condition.count;
          }
          if (matched) completeCondition(player, campaign, scope, quest, condition, snap);
        }
      }

      if (hitBudget) break;

      if (signals?.length) {
        for (const { quest, condition } of signals) {
          if (cursor < startCursor) {
            cursor++;
            continue;
          }
          cursor++;
          const existingSent = requestedSignals.get(player.id);
          if (existingSent?.has(condition.eventId)) continue;
          const snap = getSnapshot();
          rollRepeatable(scope, campaign, quest, snap);
          const record = snap.record(quest.id);
          if (record.complete || conditionState(record, condition.id).done || !unlocked(scope, campaign, quest, snap)) {
            continue;
          }
          let sent = existingSent;
          if (!sent) {
            sent = new Set();
            requestedSignals.set(player.id, sent);
          }
          sent.add(condition.eventId);
          try {
            system.sendScriptEvent?.("tzgq:request_signal", JSON.stringify({
              playerId: player.id,
              playerName: player.name,
              eventId: condition.eventId,
              campaignId: campaign.id,
              questId: quest.id,
            }));
          } catch {
            // External script event listeners are optional.
          }
        }
      }
    }

    if (hitBudget) {
      conditionCursor.set(player.id, cursor);
    } else {
      conditionCursor.delete(player.id);
      lastCheckedTick.set(player.id, nowTick);
    }
  }

  playerCursor = (start + visited) % players.length;
  return { playersChecked, checks };
}

export function startPolling() {
  if (typeof system.runInterval !== "function") return;
  system.runInterval(() => {
    try {
      pollStep(system.currentTick ?? 0);
    } catch (error) {
      console.warn(`[TZGQ] Poll error: ${error}`);
    }
  }, 1);
}
