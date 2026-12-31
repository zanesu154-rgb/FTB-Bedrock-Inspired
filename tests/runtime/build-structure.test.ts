import { afterEach, expect, it, vi } from "vitest";
import { worldStructure } from "../../src/export/worldStructure";
import { turned } from "../../src/guide/structure";
import type { BlockGrid } from "../../src/schema/structureShape";
import { loadRuntime } from "./chest-harness";

type At = { x: number; y: number; z: number };
const key = ({ x, y, z }: At) => `${x},${y},${z}`;
const loose = (type: string) => "minecraft:" + type;

/** A world of named blocks. Everything else is air. */
function game(parts: (BlockGrid & { dimensionId?: string })[], { loaded = true, players = 1 } = {}) {
  const blocks = new Map<string, string>(), done: string[] = [];
  const quest = { id: "q", chapterId: "ch", conditions: parts.map((part, i) => ({ id: "c" + i, type: "build_structure", ...worldStructure(part), ...(part.dimensionId ? { dimensionId: part.dimensionId } : {}) })) };
  const campaign = { id: "book", quests: [quest] };
  const getBlock = vi.fn((at: At) => loaded ? { typeId: blocks.get(key(at)) ?? "minecraft:air" } : undefined);
  const getBlocks = vi.fn(({ from, to }: { from: At; to: At }, { includeTypes: [id] }: { includeTypes: string[] }) => {
    if (!loaded || id.endsWith(":unknown")) throw Error("no");
    const found = [...blocks].filter(([, type]) => type === id).map(([place]) => { const [x, y, z] = place.split(",").map(Number); return { x, y, z }; })
      .filter(at => (["x", "y", "z"] as const).every(axis => at[axis] >= from[axis] && at[axis] <= to[axis]));
    return { getBlockLocationIterator: () => found[Symbol.iterator]() };
  });
  const dimension = (id: string) => ({ id, heightRange: { min: -64, max: 320 }, getBlock, getBlocks });
  const all = Array.from({ length: players }, (_, i) => ({ id: "p" + i, isValid: true, location: { x: 0.5, y: 0, z: 0.5 }, dimension: dimension("minecraft:overworld") }));
  let step = () => {};
  const system = { currentTick: 0, runInterval: (run: () => void) => { step = run; } };
  class BlockVolume { constructor(public from: At, public to: At) {} }
  loadRuntime<{ startStructures: (gate: unknown) => void }>("conditions/buildStructure.js", ["startStructures"], {
    BlockVolume, system, world: { getAllPlayers: () => all.filter(player => player.isValid) },
    campaigns: new Map([["book", campaign]]), activeBountyCampaign: () => undefined, scopeFor: () => ({}),
    createProgressSnapshot: () => ({ record: () => ({}) }), rollRepeatable: vi.fn(), conditionState: (_: unknown, id: string) => ({ done: done.includes(id) }),
    completeCondition: (_p: unknown, _c: unknown, _s: unknown, _q: unknown, condition: { id: string }) => done.push(condition.id),
  }).startStructures(() => "fresh");
  const run = (ticks = 60) => {
    let most = 0;
    for (let i = 0; i < ticks; i++) {
      const before = getBlock.mock.calls.length;
      step();
      system.currentTick++;
      most = Math.max(most, getBlock.mock.calls.length - before);
    }
    return most;
  };
  const place = (part: BlockGrid, at: At, name = (id: string) => id) => part.cells.forEach((cell, i) => {
    if (cell) blocks.set(key({ x: at.x + i % part.size[0], z: at.z + Math.floor(i / part.size[0]) % part.size[2], y: at.y + Math.floor(i / part.size[0] / part.size[2]) }), name(part.blockIds[cell - 1]));
  });
  return { blocks, done, all, dimension, getBlock, getBlocks, run, place };
}

// An L on the ground with a lamp above its corner: every direction looks different.
const corner: BlockGrid = { size: [3, 2, 2], blockIds: ["bricks", "redstone_lamp"].map(loose), cells: [1, 1, 1, 1, 0, 0, 2, 0, 0, 0, 0, 0] };
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
afterEach(() => { expect(warn).not.toHaveBeenCalled(); });

it.each([0, 1, 2, 3])("finds a structure after %i quarter turns", turns => {
  const world = game([corner]);
  let part = corner;
  for (let i = 0; i < turns; i++) part = turned(part);
  world.place(part, { x: 2, y: 1, z: -4 });
  world.run();
  expect(world.done).toEqual(["c0"]);
});

it("misses one with a block gone or a mirrored one, and does not mind other blocks in empty places", () => {
  const world = game([corner]);
  world.place(corner, { x: 2, y: 1, z: 2 });
  world.blocks.delete("4,1,2");
  world.run();
  expect(world.done).toEqual([]);
  world.blocks.set("4,1,2", loose("bricks"));
  world.blocks.set("3,1,3", loose("stone"));
  world.run();
  expect(world.done).toEqual(["c0"]);
  const mirrored = game([corner]);
  mirrored.place({ ...corner, cells: [1, 1, 1, 0, 0, 1, 2, 0, 0, 0, 0, 0] }, { x: 2, y: 1, z: 2 });
  mirrored.run();
  expect(mirrored.done).toEqual([]);
});

it("knows the other names of a block", () => {
  const part: BlockGrid = { size: [3, 1, 1], blockIds: ["oak_slab", "furnace", "waxed_exposed_cut_copper_slab"].map(loose), cells: [1, 2, 3] };
  const world = game([part]);
  world.place(part, { x: 0, y: 0, z: 0 }, id => ({ oak_slab: "oak_double_slab", furnace: "lit_furnace" } as Record<string, string>)[id.slice(10)]?.replace(/^/, "minecraft:") ?? "minecraft:waxed_exposed_double_cut_copper_slab");
  world.run();
  expect(world.done).toEqual(["c0"]);
});

it("looks at a structure that is the same from all sides only once per place", () => {
  const cube: BlockGrid = { size: [2, 2, 2], blockIds: [loose("gold_block")], cells: Array(8).fill(1) };
  const { turnsOf } = loadRuntime<{ turnsOf: (part: unknown) => unknown[] }>("conditions/buildStructure.js", ["turnsOf"], {});
  expect(turnsOf(worldStructure(cube))).toHaveLength(1);
  expect(turnsOf(worldStructure(corner))).toHaveLength(4);
});

it("reads at most 200 blocks a tick for all players, and goes on in the next one", () => {
  const cells = Array(343).fill(1);
  cells[0] = 2;
  const large: BlockGrid = { size: [7, 7, 7], blockIds: ["bricks", "beacon"].map(loose), cells };
  const world = game([large], { players: 3 });
  world.place(large, { x: -3, y: 0, z: -3 });
  const most = world.run(8);
  expect(most).toBe(200);
  expect(world.done).toContain("c0");
});

it("starts again when the player goes to another dimension or leaves", () => {
  const cells = Array(343).fill(1);
  cells[0] = 2;
  const large: BlockGrid = { size: [7, 7, 7], blockIds: ["bricks", "beacon"].map(loose), cells };
  const world = game([{ ...large, dimensionId: "minecraft:overworld" }]);
  world.place(large, { x: -3, y: 0, z: -3 });
  world.run(2);
  world.all[0].dimension = world.dimension("minecraft:nether");
  world.run(120);
  expect(world.done).toEqual([]);
  world.all[0].dimension = world.dimension("minecraft:overworld");
  world.run(62);
  expect(world.done).toEqual(["c0"]);
  const gone = game([large]);
  gone.place(large, { x: -3, y: 0, z: -3 });
  gone.run(2);
  gone.all[0].isValid = false;
  gone.run(60);
  expect(gone.done).toEqual([]);
});

it("takes what is not loaded or not known for not built, and stays inside the world", () => {
  const world = game([corner], { loaded: false });
  world.run();
  expect(world.done).toEqual([]);
  const odd: BlockGrid = { size: [1, 1, 1], blockIds: ["pack:unknown"], cells: [1] };
  const other = game([odd, corner]);
  other.place(corner, { x: 1, y: -64, z: 1 });
  other.all[0].location.y = -63;
  other.run();
  expect(other.done).toEqual(["c1"]);
  expect(Math.min(...other.getBlocks.mock.calls.map(([area]) => area.from.y))).toBe(-64);
});

it("starts from a block that does not fill the ground", () => {
  const part: BlockGrid = { size: [2, 2, 1], blockIds: ["stone", "gold_block"].map(loose), cells: [1, 2, 2, 2] };
  expect(worldStructure(part).first).toBe(2);
});
