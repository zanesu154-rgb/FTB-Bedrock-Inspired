import { system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { completeCondition } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor, unlocked } from "../progress/store.js";

export const POLL_INTERVAL_TICKS = 20;
export const MAX_PLAYERS_PER_TICK = 8;
export const MAX_CHECKS_PER_TICK = 64;

const lastCheckedTick = new Map();
const requestedSignals = new Map();
let playerCursor = 0;

export function clearPollState(playerId) {
  lastCheckedTick.delete(playerId);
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
    const last = lastCheckedTick.get(player.id);
    if (last !== undefined && nowTick - last < POLL_INTERVAL_TICKS) continue;

    playersChecked++;
    lastCheckedTick.set(player.id, nowTick);

    let location;
    let dimensionId;
    const tagState = { tags: undefined, tagCache: new Map() };
    const scoreCache = new Map();
    const getLocation = () => (location ??= player.location);
    const getDimensionId = () => (dimensionId ??= player.dimension?.id);

    for (const campaign of campaigns.values()) {
      const polls = campaign.pollConditions;
      const signals = campaign.scriptEvents;
      if (!polls?.length && !signals?.length) continue;
      let scope;
      try {
        scope = scopeFor(player, campaign);
      } catch {
        continue;
      }
      if (!scope) continue;
      const snapshot = createProgressSnapshot(scope, campaign);

      if (polls?.length) {
        for (const { quest, condition } of polls) {
          if (checks >= MAX_CHECKS_PER_TICK) break;
          rollRepeatable(scope, campaign, quest, snapshot);
          const record = snapshot.record(quest.id);
          if (record.complete || conditionState(record, condition.id).done || !unlocked(scope, campaign, quest, snapshot)) {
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
          }
          if (matched) completeCondition(player, campaign, scope, quest, condition, snapshot);
        }
      }

      if (signals?.length) {
        for (const { quest, condition } of signals) {
          rollRepeatable(scope, campaign, quest, snapshot);
          const record = snapshot.record(quest.id);
          if (record.complete || conditionState(record, condition.id).done || !unlocked(scope, campaign, quest, snapshot)) {
            continue;
          }
          let sent = requestedSignals.get(player.id);
          if (!sent) {
            sent = new Set();
            requestedSignals.set(player.id, sent);
          }
          if (sent.has(condition.eventId)) continue;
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

      if (checks >= MAX_CHECKS_PER_TICK) break;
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
