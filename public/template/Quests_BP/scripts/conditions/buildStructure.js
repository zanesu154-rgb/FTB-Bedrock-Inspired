// Installed only for books containing build_structure (docs/spec/structure-condition.md).
// Looks for a fixed structure around each player: first for its rarest block, then for all the others from there.
import { BlockVolume, system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { activeBountyCampaign } from "../bounty/index.js";
import { completeCondition } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor } from "../progress/store.js";

const PERIOD = 60;
/** Blocks read in one tick, for all players together. A search for the rarest block costs as much as a whole tick. */
const READS = 200;
const RADIUS = 8;
const PLACES = 256;

function indexStructures(campaign) {
  return campaign.quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "build_structure")
    .map(condition => ({ quest, condition })));
}

/**
 * The structure in its four directions. Cells run along x, then z, then y: 0 is empty, 1 the first of `blocks`.
 * All places are counted from one of the rarest blocks. Directions that look the same are left out.
 */
export function turnsOf({ size: [width, , depth], blocks, cells, first }) {
  const filled = cells.flatMap((block, i) => block ? [{ x: i % width, z: Math.floor(i / width) % depth, y: Math.floor(i / width / depth), block }] : []);
  const count = blocks.map((_, i) => filled.filter(cell => cell.block === i + 1).length);
  const seen = new Set(), turns = [];
  for (const turn of [({ x, z }) => [x, z], ({ x, z }) => [-z, x], ({ x, z }) => [-x, -z], ({ x, z }) => [z, -x]]) {
    const all = filled.map(cell => { const [x, z] = turn(cell); return { x, y: cell.y, z, block: cell.block }; });
    const left = Math.min(...all.map(cell => cell.x)), back = Math.min(...all.map(cell => cell.z));
    for (const cell of all) { cell.x -= left; cell.z -= back; }
    all.sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x);
    const key = all.map(cell => `${cell.x},${cell.y},${cell.z},${cell.block}`).join(";");
    if (seen.has(key)) continue;
    seen.add(key);
    const anchor = all.find(cell => cell.block === first);
    if (!anchor) continue;
    // Rare blocks first, so that a wrong place is given up early.
    turns.push(all.filter(cell => cell !== anchor).sort((a, b) => count[a.block - 1] - count[b.block - 1])
      .map(cell => ({ x: cell.x - anchor.x, y: cell.y - anchor.y, z: cell.z - anchor.z, block: cell.block })));
  }
  return turns;
}

/** Where a block stands around a point, near ones first. */
function placesOf(dimension, center, ids) {
  const { min, max } = dimension.heightRange ?? { min: -64, max: 320 };
  const low = Math.max(min, center.y - RADIUS), high = Math.min(max - 1, center.y + RADIUS);
  if (low > high) return [];
  const found = [];
  for (const id of ids) {
    try {
      const area = new BlockVolume({ x: center.x - RADIUS, y: low, z: center.z - RADIUS }, { x: center.x + RADIUS, y: high, z: center.z + RADIUS });
      found.push(...dimension.getBlocks(area, { includeTypes: [id] }, false).getBlockLocationIterator());
    } catch {
      // Not loaded, or the game does not know this block. The other names can still stand there.
    }
  }
  const distance = at => (at.x - center.x) ** 2 + (at.y - center.y) ** 2 + (at.z - center.z) ** 2;
  return found.map(at => ({ at, far: distance(at) })).sort((a, b) => a.far - b.far).slice(0, PLACES).map(({ at }) => at);
}

/** Yields what the next step costs, before it is taken. */
function* find(dimension, center, { turns, blocks, first }) {
  yield READS;
  const places = placesOf(dimension, center, blocks[first - 1]);
  for (const place of places) for (const turn of turns) {
    let same = true;
    for (const cell of turn) {
      yield 1;
      let id;
      try { id = dimension.getBlock({ x: place.x + cell.x, y: place.y + cell.y, z: place.z + cell.z })?.typeId; } catch { /* outside the world */ }
      if (!blocks[cell.block - 1].includes(id)) { same = false; break; }
    }
    if (same) return true;
  }
  return false;
}

export function startStructures(pollEligibility) {
  const books = [...campaigns.values()].map(campaign => ({ campaign, entries: indexStructures(campaign) }))
    .filter(book => book.entries.length);
  const shapes = new Map(), waiting = new Map();
  let nextRound = 0, job;

  const keyOf = ({ size, blocks, cells }) => JSON.stringify([size, blocks, cells]);
  const shapeOf = (key, condition) => {
    if (!shapes.has(key)) shapes.set(key, { blocks: condition.blocks, first: condition.first, turns: turnsOf(condition) });
    return shapes.get(key);
  };

  /** The conditions that this player can meet now. */
  function open(player) {
    const active = activeBountyCampaign(player);
    const list = active ? [...books, { ...active, entries: indexStructures(active.campaign) }] : books;
    const found = [];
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
        found.push({ key: keyOf(condition), quest, condition, campaign, scope, snapshot });
      }
    }
    return found;
  }

  function* visit(player) {
    const { dimension, location } = player;
    const center = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) };
    for (const [key, condition] of new Map(open(player).map(({ key, condition }) => [key, condition]))) {
      if (!(yield* find(dimension, center, shapeOf(key, condition)))) continue;
      // The search took some ticks, so look again at what is still open.
      for (const { quest, condition, campaign, scope, snapshot } of open(player).filter(entry => entry.key === key)) {
        completeCondition(player, campaign, scope, quest, condition, snapshot);
      }
    }
  }

  function next() {
    const entry = waiting.entries().next().value;
    if (!entry) return undefined;
    waiting.delete(entry[0]);
    if (!entry[1].isValid) return next();
    return { player: entry[1], dimension: entry[1].dimension.id, steps: visit(entry[1]), cost: 0 };
  }

  system.runInterval(() => {
    const tick = system.currentTick;
    if (tick >= nextRound) {
      nextRound = tick + PERIOD;
      for (const player of world.getAllPlayers()) if (job?.player.id !== player.id) waiting.set(player.id, player);
    }
    // A player who left or went to another dimension starts again in the next round.
    if (job && (!job.player.isValid || job.player.dimension.id !== job.dimension)) job = undefined;
    // Players without open conditions cost little, but a crowd of them should not share a tick.
    let left = READS, visits = 0;
    while (true) {
      if (!job) {
        if (visits++ >= 4) return;
        job = next();
        if (!job) return;
      }
      if (job.cost > left) return;
      left -= job.cost;
      try {
        const step = job.steps.next();
        if (step.done) job = undefined;
        else job.cost = step.value;
      } catch (error) {
        job = undefined;
        console.warn(`[TZGQ] Structure poll: ${error}`);
      }
    }
  }, 1);
}
