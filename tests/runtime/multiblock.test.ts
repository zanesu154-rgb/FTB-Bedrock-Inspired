import { expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";

type Machine = { block: string; x: number; tags?: string[] };
function world(machines: Machine[], conditions: Record<string, unknown>[], forge?: { x: number; formed: boolean }) {
  const quest = { id: "q", chapterId: "ch", conditions: conditions.map((condition, i) => ({ id: "c" + i, type: "active_multiblock", radius: 8, ...condition })) };
  const done: string[] = [];
  const entities = machines.map(({ block, x, tags = [] }) => ({ block, location: { x, y: 0, z: 0 }, getTags: () => tags }));
  const getEntities = vi.fn(({ maxDistance, families }: { maxDistance: number; families: string[] }) => families[0] === "dorios:multiblock" ? entities.filter(entity => entity.location.x <= maxDistance) : []);
  const getBlocks = (area: { to: { x: number } }) => {
    if (!forge) throw Error("BlockFilter could not resolve include type");
    return { getBlockLocationIterator: () => (forge.x <= area.to.x ? [{ x: forge.x, y: 0, z: 0 }] : [])[Symbol.iterator]() };
  };
  const player = { id: "p", isValid: true, location: { x: 0, y: 0, z: 0 }, dimension: { id: "minecraft:overworld", heightRange: { min: -64, max: 320 }, getEntities, getBlocks,
    getBlock: (at: { x: number }) => ({ typeId: entities.find(entity => entity.location.x === at.x)?.block, permutation: { getState: () => forge?.formed } }) } };
  let step = () => {};
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  loadRuntime<{ startMultiblocks: (gate: unknown) => void }>("conditions/multiblock.js", ["startMultiblocks"], {
    BlockVolume: class { constructor(public from: unknown, public to: unknown) {} },
    world: { getAllPlayers: () => [player] }, system: { currentTick: 1, runInterval: (run: () => void) => { step = run; } },
    campaigns: new Map([["book", { id: "book", quests: [quest] }]]), activeBountyCampaign: () => undefined, scopeFor: () => ({}),
    createProgressSnapshot: () => ({ record: () => ({}) }), rollRepeatable: vi.fn(), conditionState: () => ({ done: false }),
    completeCondition: (_p: unknown, _c: unknown, _s: unknown, _q: unknown, condition: { id: string }) => done.push(condition.id),
  }).startMultiblocks(() => "fresh");
  step();
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
  return { done, getEntities };
}
// As printed in game with Heavy Machinery 0.5.2.
const link = ["dorios:link_node:[1,2,3]"], condenser = "utilitycraft:power_condenser_controller", tank = "utilitycraft:gas_tank_controller";

it("counts only a machine that is active", () => {
  expect(world([{ block: condenser, x: 2, tags: ["other"] }], [{}, { blockId: condenser }]).done).toEqual([]);
  expect(world([{ block: condenser, x: 2, tags: link }], [{}, { blockId: condenser }, { blockId: tank }, { blockId: tank, ids: [tank, condenser] }]).done).toEqual(["c0", "c1", "c3"]);
});

it("respects range and dimension, and looks machines up once for each range", () => {
  const { done, getEntities } = world([{ block: condenser, x: 12, tags: link }], [{}, { radius: 16 }, { radius: 16, blockId: condenser }, { radius: 16, dimensionId: "minecraft:nether" }]);
  expect(done).toEqual(["c1", "c2"]);
  expect(getEntities).toHaveBeenCalledTimes(2);
});

it("reads the primitive forge from its block", () => {
  const forge = "utilitycraft:primitive_forge";
  expect(world([], [{}, { blockId: forge }, { blockId: condenser }], { x: 3, formed: true }).done).toEqual(["c0", "c1"]);
  expect(world([], [{}, { blockId: forge }], { x: 3, formed: false }).done).toEqual([]);
  expect(world([], [{}, { blockId: forge }]).done).toEqual([]);
});
