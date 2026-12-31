// Installed only for books containing active_multiblock (docs/spec/structure-condition.md).
// UtilityCraft checks its multiblock machines itself. An invisible entity at the controller carries a tag for each
// port while the machine is active. The primitive forge has a block state instead. This module only reads them.
import { BlockVolume, system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { activeBountyCampaign } from "../bounty/index.js";
import { completeCondition } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor } from "../progress/store.js";

const PERIOD = 60;
const FAMILY = "dorios:multiblock";
const LINK = "dorios:link_node:[";
const FORGE = "utilitycraft:primitive_forge";
const FORMED = "utilitycraft:formed";

function indexMultiblocks(campaign) {
  return campaign.quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "active_multiblock")
    .map(condition => ({ quest, condition })));
}

/** Machines and forges are looked up once for each radius, for all of a player's conditions. */
function scanner({ dimension, location }) {
  const active = new Map(), forges = new Map();
  const cached = (map, radius, read) => {
    if (!map.has(radius)) map.set(radius, read(radius));
    return map.get(radius);
  };
  const machines = radius => dimension.getEntities({ location, maxDistance: radius, families: [FAMILY] })
    .filter(entity => entity.getTags().some(tag => tag.startsWith(LINK)))
    .map(entity => { try { return dimension.getBlock(entity.location)?.typeId; } catch { return undefined; } });
  const forged = radius => {
    const { min, max } = dimension.heightRange ?? { min: -64, max: 320 };
    const x = Math.floor(location.x), y = Math.floor(location.y), z = Math.floor(location.z);
    const low = Math.max(min, y - radius), high = Math.min(max - 1, y + radius);
    if (low > high) return false;
    try {
      const area = new BlockVolume({ x: x - radius, y: low, z: z - radius }, { x: x + radius, y: high, z: z + radius });
      for (const at of dimension.getBlocks(area, { includeTypes: [FORGE] }, true).getBlockLocationIterator()) {
        if (dimension.getBlock(at)?.permutation.getState(FORMED) === true) return true;
      }
    } catch { /* The game does not know this block without UtilityCraft. */ }
    return false;
  };
  return condition => {
    const radius = condition.radius ?? 8;
    const wanted = condition.ids ?? (condition.blockId ? [condition.blockId] : undefined);
    return cached(active, radius, machines).some(id => !wanted || wanted.includes(id)) ||
      (!wanted || wanted.includes(FORGE)) && cached(forges, radius, forged);
  };
}

export function startMultiblocks(pollEligibility) {
  const books = [...campaigns.values()].map(campaign => ({ campaign, entries: indexMultiblocks(campaign) }))
    .filter(book => book.entries.length);
  const pending = new Map();
  let nextRound = 0;

  function process(player) {
    const active = activeBountyCampaign(player);
    const list = active ? [...books, { ...active, entries: indexMultiblocks(active.campaign) }] : books;
    const scan = scanner(player);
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
        if (scan(condition)) completeCondition(player, campaign, scope, quest, condition, snapshot);
      }
    }
  }

  system.runInterval(() => {
    const tick = system.currentTick;
    if (tick >= nextRound) {
      nextRound = tick + PERIOD;
      for (const player of world.getAllPlayers()) pending.set(player.id, player);
    }
    // One player per tick.
    const job = pending.entries().next().value;
    if (!job) return;
    pending.delete(job[0]);
    try {
      if (job[1].isValid) process(job[1]);
    } catch (error) {
      console.warn(`[TZGQ] Multiblock poll: ${error}`);
    }
  }, 1);
}
