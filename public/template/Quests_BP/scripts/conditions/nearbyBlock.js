// Optional Bedrock module, installed only for books containing nearby_block.
import { BlockVolume, system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { activeBountyCampaign } from "../bounty/index.js";
import { completeCondition } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor } from "../progress/store.js";

const PERIOD = 60;
const BLOCK_BUDGET = 17 ** 3;

function indexNearby(campaign) {
  return campaign.quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "nearby_block")
    .map(condition => ({ quest, condition })));
}

function scan(player, radius, types, needed) {
  const { x, y, z } = player.location;
  const corner = d => ({ x: Math.floor(x) + d, y: Math.floor(y) + d, z: Math.floor(z) + d });
  try {
    // false rejects a partially loaded region. Never credit a partial sample.
    const matches = player.dimension.getBlocks(new BlockVolume(corner(-radius), corner(radius)),
      { includeTypes: types }, false);
    let count = 0;
    for (const _ of matches.getBlockLocationIterator()) {
      if (++count >= needed) break;
    }
    return count;
  } catch {
    // Unloaded chunks, world bounds, or an unavailable block from another pack.
    return 0;
  }
}

export function startNearby(pollEligibility) {
  const books = [...campaigns.values()].map(campaign => ({ campaign, entries: indexNearby(campaign) }))
    .filter(book => book.entries.length);
  // A FIFO of players, not snapshots. Resolve team membership, dimensions and
  // accepted bounties again after any deferral.
  const pending = new Map();
  const available = new Map();
  let nextRound = 0;

  function process(player, resume) {
    const active = activeBountyCampaign(player);
    const list = active ? [...books, { ...active, entries: indexNearby(active.campaign) }] : books;
    const groups = new Map();
    for (const { campaign, entries, scope: bountyScope } of list) {
      if (!entries.length) continue;
      const scope = bountyScope ?? scopeFor(player, campaign);
      if (!scope) continue;
      const snapshot = createProgressSnapshot(scope, campaign);
      for (const { quest, condition } of entries) {
        if (campaign.missingAddons?.(quest.chapterId)?.length) continue; // @addons
        if (condition.dimensionId && condition.dimensionId !== player.dimension.id) continue;
        rollRepeatable(scope, campaign, quest, snapshot);
        const record = snapshot.record(quest.id);
        if (record.complete || conditionState(record, condition.id).done ||
            pollEligibility(scope, campaign, quest, snapshot) === "skip") continue;
        const radius = condition.radius ?? 6;
        if (!Number.isInteger(radius) || radius < 2 || radius > 8) continue;
        const types = condition.ids ?? [condition.blockId];
        const key = radius + ":" + types.join(",");
        if (resume.has(key)) continue;
        if (!groups.has(key)) groups.set(key, { radius, types, needed: 1, targets: [] });
        const group = groups.get(key);
        group.needed = Math.max(group.needed, condition.count ?? 1);
        group.targets.push({ quest, condition, campaign, scope, snapshot });
      }
    }
    let remaining = BLOCK_BUDGET;
    for (const [key, group] of groups) {
      const cost = (2 * group.radius + 1) ** 3;
      if (cost > remaining) return false;
      remaining -= cost;
      resume.add(key);
      const count = scan(player, group.radius, group.types, group.needed);
      for (const { quest, condition, campaign, scope, snapshot } of group.targets) {
        if (count >= (condition.count ?? 1)) completeCondition(player, campaign, scope, quest, condition, snapshot);
      }
    }
    return true;
  }

  system.runInterval(() => {
    const tick = system.currentTick;
    if (tick >= nextRound) {
      nextRound = tick + PERIOD;
      const players = world.getAllPlayers();
      const online = new Set(players.map(player => player.id));
      for (const id of available.keys()) if (!online.has(id)) available.delete(id);
      for (const player of players) {
        if (!pending.has(player.id)) pending.set(player.id, { player, resume: new Set() });
      }
    }
    // One player per tick bounds all simultaneous scans, including bounties.
    const job = pending.entries().next().value;
    if (!job) return;
    const [id, state] = job;
    pending.delete(id);
    try {
      if (!state.player.isValid) return;
      if (tick < (available.get(id) ?? 0) || !process(state.player, state.resume)) {
        pending.set(id, state);
      } else {
        available.set(id, tick + PERIOD);
      }
    } catch (error) {
      console.warn(`[TZGQ] Nearby block poll: ${error}`);
    }
  }, 1);
}
