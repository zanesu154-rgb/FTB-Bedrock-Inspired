// Installed only for books containing nearby_energy (docs/spec/energy-condition.md, liquid-gas-condition.md).
// UtilityCraft keeps what each machine stores in world scoreboards, under an invisible entity at the machine.
// Tags on that entity name the liquid or gas in each of its slots.
// This module only reads them.
import { system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { activeBountyCampaign } from "../bounty/index.js";
import { completeCondition } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor } from "../progress/store.js";

const PERIOD = 60;
const FAMILIES = { battery: ["dorios:battery"], machine: ["dorios:machine"], generator: ["dorios:generator"] };
FAMILIES.any = Object.values(FAMILIES).flat();
const STORES = {
  liquid: { board: "fluid", family: "dorios:fluid_container" },
  gas: { board: "gas", family: "dorios:gas_container" },
};
const MAX_SLOTS = 8;
/** Creative tanks lack the family of the other tanks. */
const CREATIVE_TANK = "utilitycraft:infinite_tank";

function indexEnergy(campaign) {
  return campaign.quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "nearby_energy")
    .map(condition => ({ quest, condition })));
}

/** The pack creates its scoreboards after the world loads, so look them up again for each player. */
function scoreboards() {
  const found = new Map();
  return name => {
    if (!found.has(name)) found.set(name, world.scoreboard.getObjective(name));
    return found.get(name);
  };
}

function stored(board, entity, value, exponent) {
  const read = name => {
    try { return board(name)?.getScore(entity) ?? 0; } catch { return 0; }
  };
  const amount = read(value);
  return amount > 0 ? amount * 10 ** read(exponent) : 0;
}

const plain = (resource, name) => resource === "gas" ? name.replace(/_gas$/, "") : name;

/** Each slot of a machine counts on its own. */
function slotsOf(board, entity, resource) {
  const name = STORES[resource].board;
  return entity.getTags().flatMap(tag => {
    const match = /^(fluid|gas)(\d+)Type:(.+)$/.exec(tag);
    if (match?.[1] !== name || Number(match[2]) >= MAX_SLOTS) return [];
    return [{ content: plain(resource, match[3]), amount: stored(board, entity, `${name}_${match[2]}`, `${name}Exp_${match[2]}`) }];
  });
}

/** The entity filters to look through for a condition. */
function groupsFor({ resource, target }, blocks) {
  if (!resource) return (blocks ? FAMILIES.any : FAMILIES[target] ?? FAMILIES.any).map(family => ({ families: [family] }));
  const { family } = STORES[resource];
  if (blocks || !target || target === "any") return [{ families: [family] }];
  if (target === "tank") return [{ families: [family, "tank"] }, { families: [family], type: CREATIVE_TANK }];
  return FAMILIES[target].map(kind => ({ families: [family, kind] }));
}

function blockAt(dimension, location) {
  try { return dimension.getBlock(location)?.typeId; } catch { return undefined; }
}

/** Machines are looked up once per group and radius, and read once each, for all of a player's conditions. */
function scanner(player, board) {
  const { dimension, location } = player;
  const groups = new Map();
  const machines = new Map();
  const near = (group, radius) => {
    const key = JSON.stringify([group, radius]);
    if (!groups.has(key)) groups.set(key, dimension.getEntities({ location, maxDistance: radius, ...group }).map(entity => {
      if (!machines.has(entity.id)) machines.set(entity.id, { entity, location: entity.location });
      return machines.get(entity.id);
    }));
    return groups.get(key);
  };
  const holds = (machine, { resource, content, amount }) => {
    if (!resource) return (machine.energy ??= stored(board, machine.entity, "energy", "energyExp")) >= amount;
    return (machine[resource] ??= slotsOf(board, machine.entity, resource))
      .some(slot => slot.amount >= amount && (!content || slot.content === plain(resource, content)));
  };
  return condition => {
    if (!board(condition.resource ? STORES[condition.resource].board + "_0" : "energy")) return false;
    const blocks = condition.ids ?? (condition.blockId ? [condition.blockId] : undefined);
    return groupsFor(condition, blocks).some(group => near(group, condition.radius ?? 8).some(machine =>
      holds(machine, condition) && (!blocks || blocks.includes(machine.block ??= blockAt(dimension, machine.location)))));
  };
}

export function startEnergy(pollEligibility) {
  const books = [...campaigns.values()].map(campaign => ({ campaign, entries: indexEnergy(campaign) }))
    .filter(book => book.entries.length);
  const pending = new Map();
  let nextRound = 0;

  function process(player) {
    const active = activeBountyCampaign(player);
    const list = active ? [...books, { ...active, entries: indexEnergy(active.campaign) }] : books;
    const scan = scanner(player, scoreboards());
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
