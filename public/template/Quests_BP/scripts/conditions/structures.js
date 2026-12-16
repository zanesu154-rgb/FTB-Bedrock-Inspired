import { BlockVolume, system, world } from "@minecraft/server";
import config from "../config/quests_config.js";
import { campaigns } from "../config/index.js";
import { activeBountyCampaign } from "../bounty/index.js";
import { completeCondition } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor, unlocked } from "../progress/store.js";

// RandomSpreadStructurePlacement region mixing and the public java.util.Random
// nextInt contract. Keep the seed as a decimal string until BigInt conversion.
export function regionCenter(seed, placement, rx, rz) {
  const { spacing, separation, salt, spread_type } = placement;
  const range = BigInt(spacing - separation);
  const mixed = BigInt(seed) + BigInt(salt) + 341873128712n * BigInt(rx) + 132897987541n * BigInt(rz);
  const multiplier = 25214903917n;
  let state = BigInt.asUintN(48, mixed ^ multiplier);
  const period = 2147483648n;
  const limit = period - period % range;
  function draw() {
    let sample;
    do {
      state = BigInt.asUintN(48, state * multiplier + 11n);
      sample = state >> 17n;
    } while (sample >= limit);
    return Number(period % range === 0n ? sample * range / period : sample % range);
  }
  const axis = region => {
    const offset = spread_type === "triangular" ? Math.floor((draw() + draw()) / 2) : draw();
    return 16 * (spacing * region + offset) + 8;
  };
  return { x: axis(rx), z: axis(rz) };
}

export function matchesBiome(rule, dimension, point) {
  if (!rule) return true;
  if (rule.all) return rule.all.every(test => matchesBiome(test, dimension, point));
  if (rule.any) return rule.any.some(test => matchesBiome(test, dimension, point));
  const hit = rule.tag
    ? dimension.containsBiomes(new BlockVolume(point, point), { includeTags: [rule.value] }, true)
    : dimension.getBiome(point).id === rule.value;
  return hit !== rule.exclude;
}

// A smaller recorded distance can satisfy a wider radius, never the reverse.
export function nearestDistance(seed, placement, dimension, location, radius) {
  const size = placement.spacing * 16;
  let best = Infinity;
  const { x, y, z } = location;
  for (let i = Math.floor((x - radius) / size); i <= Math.floor((x + radius) / size); i++) {
    for (let j = Math.floor((z - radius) / size); j <= Math.floor((z + radius) / size); j++) {
      const center = regionCenter(seed, placement, i, j);
      const distance = Math.hypot(center.x - x, center.z - z);
      if (distance > radius || distance >= best) continue;
      try {
        if (matchesBiome(placement.filter, dimension, { ...center, y: Math.floor(y) })) best = distance;
      } catch { /* A candidate can be in an unloaded chunk. Retry next round. */ }
    }
  }
  return best;
}

function entries(campaign) {
  return campaign.quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "enter_structure")
    .map(condition => ({ quest, condition })));
}

// Keep property identifiers short even with long custom IDs. Include the full
// placement in the identity so pack updates cannot reuse stale discoveries.
const discoveryKeys = new WeakMap();
function discoveryKey(id, placement) {
  if (!discoveryKeys.has(placement)) {
    let value = 14695981039346656037n;
    for (const char of JSON.stringify([id, placement])) {
      value = BigInt.asUintN(64, (value ^ BigInt(char.codePointAt(0))) * 1099511628211n);
    }
    discoveryKeys.set(placement, "tzgq:found:" + value.toString(16));
  }
  return discoveryKeys.get(placement);
}

export function inspectStructures(player, indexed, placements, seed) {
  const pending = new Map();
  const bounty = activeBountyCampaign(player);
  const groups = bounty ? [...indexed, [bounty.campaign, entries(bounty.campaign)]] : indexed;
  for (const [campaign, targets] of groups) {
    let scope, snapshot;
    for (const { quest, condition } of targets) {
      const id = condition.structureId;
      const placement = placements[id];
      if (!placement || player.dimension.id !== placement.dimensionId) continue;
      scope ??= campaign === bounty?.campaign ? bounty.scope : scopeFor(player, campaign);
      if (!scope) break;
      snapshot ??= createProgressSnapshot(scope, campaign);
      rollRepeatable(scope, campaign, quest, snapshot);
      const record = snapshot.record(quest.id);
      if (record.complete || conditionState(record, condition.id).done) continue;
      const mode = quest.lockedProgress ?? campaign.chapters?.find(ch => ch.id === quest.chapterId)?.lockedProgress ?? campaign.lockedProgress;
      const fresh = mode === "afterUnlock" || record.cycle > 0 || !!scope.bountyRecord;
      if (fresh && !unlocked(scope, campaign, quest, snapshot)) continue;
      if (!pending.has(id)) pending.set(id, []);
      pending.get(id).push({ campaign, scope, quest, condition, snapshot, fresh });
    }
  }
  for (const [id, tasks] of pending) {
    const placement = placements[id];
    const key = discoveryKey(id, placement);
    const previous = player.getDynamicProperty(key);
    const best = typeof previous === "number" ? previous : Infinity;
    const radius = Math.max(...tasks.map(task => task.condition.radius ?? 32));
    const distance = nearestDistance(seed, placement, player.dimension, player.location, radius);
    if (distance < best) player.setDynamicProperty(key, distance);
    for (const { campaign, scope, quest, condition, snapshot, fresh } of tasks) {
      if ((fresh ? distance : Math.min(distance, best)) <= (condition.radius ?? 32)) {
        completeCondition(player, campaign, scope, quest, condition, snapshot);
      }
    }
  }
}

export function startStructurePolling() {
  const indexed = Array.from(campaigns.values(), campaign => [campaign, entries(campaign)]).filter(([, tasks]) => tasks.length);
  // Take one roster per round. Recheck the live player and dimension at
  // execution time, distributing the roster across all sixty ticks.
  system.runInterval(() => {
    const players = world.getAllPlayers();
    const batches = Math.min(60, players.length);
    for (let slot = 0; slot < batches; slot++) {
      system.runTimeout(() => {
        for (let i = slot; i < players.length; i += batches) {
          const player = players[i];
          if (!player.isValid) continue;
          try { inspectStructures(player, indexed, config.structures, world.seed); }
          catch (error) { console.warn(`[TZGQ] Structure check: ${error}`); }
        }
      }, slot + 1);
    }
  }, 60);
}
