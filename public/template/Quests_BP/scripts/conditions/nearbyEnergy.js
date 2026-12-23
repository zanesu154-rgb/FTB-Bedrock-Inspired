// Installed only for books containing nearby_energy (docs/spec/energy-condition.md).
// UtilityCraft keeps each machine's energy in world scoreboards, under an invisible entity at the machine.
// This module only reads them.
import { system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { activeBountyCampaign } from "../bounty/index.js";
import { completeCondition } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor } from "../progress/store.js";

const PERIOD = 60;
const FAMILIES = { battery: ["dorios:battery"], machine: ["dorios:machine"], generator: ["dorios:generator"] };
FAMILIES.any = Object.values(FAMILIES).flat();

function indexEnergy(campaign) {
  return campaign.quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "nearby_energy")
    .map(condition => ({ quest, condition })));
}

/** The pack creates its scoreboards after the world loads, so look them up each time. */
function objectives() {
  const energy = world.scoreboard.getObjective("energy");
  return energy && { energy, exponent: world.scoreboard.getObjective("energyExp") };
}

function stored({ energy, exponent }, entity) {
  const read = objective => {
    try { return objective?.getScore(entity) ?? 0; } catch { return 0; }
  };
  const value = read(energy);
  return value > 0 ? value * 10 ** read(exponent) : 0;
}

function blockAt(dimension, location) {
  try { return dimension.getBlock(location)?.typeId; } catch { return undefined; }
}

/** Machines are looked up once per family and radius, and read once each, for all of a player's conditions. */
function scanner(player, boards) {
  const { dimension, location } = player;
  const groups = new Map();
  const machines = new Map();
  const near = (family, radius) => {
    const key = family + radius;
    if (!groups.has(key)) groups.set(key, dimension.getEntities({ location, maxDistance: radius, families: [family] }).map(entity => {
      if (!machines.has(entity.id)) machines.set(entity.id, { amount: stored(boards, entity), location: entity.location });
      return machines.get(entity.id);
    }));
    return groups.get(key);
  };
  return condition => {
    const blocks = condition.ids ?? (condition.blockId ? [condition.blockId] : undefined);
    const families = blocks ? FAMILIES.any : FAMILIES[condition.target] ?? FAMILIES.any;
    return families.some(family => near(family, condition.radius ?? 8).some(machine => {
      if (machine.amount < condition.amount) return false;
      return !blocks || blocks.includes(machine.block ??= blockAt(dimension, machine.location));
    }));
  };
}

export function startEnergy(pollEligibility) {
  const books = [...campaigns.values()].map(campaign => ({ campaign, entries: indexEnergy(campaign) }))
    .filter(book => book.entries.length);
  const pending = new Map();
  let nextRound = 0;

  function process(player) {
    const boards = objectives();
    if (!boards) return;
    const active = activeBountyCampaign(player);
    const list = active ? [...books, { ...active, entries: indexEnergy(active.campaign) }] : books;
    const scan = scanner(player, boards);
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
      console.warn(`[TZGQ] Nearby energy poll: ${error}`);
    }
  }, 1);
}
