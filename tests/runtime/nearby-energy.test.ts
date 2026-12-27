import { expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";

type Machine = { id: string; family: string | string[]; block: string; x: number; typeId?: string; energy?: number; exponent?: number; tags?: string[]; scores?: Record<string, number> };

function world(machines: Machine[], conditions: Record<string, unknown>[], boards = true) {
  const quest = { id: "q", chapterId: "ch", conditions: conditions.map((condition, i) => ({ id: "c" + i, type: "nearby_energy", radius: 8, amount: 64000, target: "any", ...condition })) };
  const campaign = { id: "book", quests: [quest] };
  const done = new Set<string>();
  const entities = machines.map(machine => ({ ...machine, getTags: () => machine.tags ?? [], location: { x: machine.x, y: 0, z: 0 } }));
  const score = (name: string) => ({ getScore: (entity: Machine) => {
    const value = name === "energy" ? entity.energy : name === "energyExp" ? entity.exponent : entity.scores?.[name];
    if (value === undefined) throw Error("no score");
    return value;
  } });
  const getEntities = vi.fn(({ maxDistance, families, type }: { maxDistance: number; families: string[]; type?: string }) =>
    entities.filter(entity => entity.x <= maxDistance && (!type || entity.typeId === type) && families.every(family => [entity.family].flat().includes(family))));
  const player = { id: "p", isValid: true, location: { x: 0, y: 0, z: 0 }, dimension: { id: "minecraft:overworld", getEntities,
    getBlock: (at: { x: number }) => ({ typeId: entities.find(entity => entity.location.x === at.x)!.block }) } };
  let step = () => {};
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const api = loadRuntime<{ startEnergy: (gate: unknown) => void }>("conditions/nearbyEnergy.js", ["startEnergy"], {
    world: { getAllPlayers: () => [player], scoreboard: { getObjective: (name: string) => boards ? score(name) : undefined } },
    system: { currentTick: 1, runInterval: (run: () => void) => { step = run; } },
    campaigns: new Map([["book", campaign]]), activeBountyCampaign: () => undefined, scopeFor: () => ({}),
    createProgressSnapshot: () => ({ record: () => ({}) }), rollRepeatable: vi.fn(), conditionState: (_: unknown, id: string) => ({ done: done.has(id) }),
    completeCondition: (_p: unknown, _c: unknown, _s: unknown, _q: unknown, condition: { id: string }) => done.add(condition.id),
  });
  api.startEnergy(() => "fresh");
  step();
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
  return { done: [...done], getEntities };
}

// As printed in game with UtilityCraft 3.6.3: the creative battery belongs to the generators.
const machines: Machine[] = [
  { id: "1", family: "dorios:generator", block: "utilitycraft:creative_battery", x: 1, energy: 1_000_000_000, exponent: 0 },
  { id: "2", family: "dorios:machine", block: "utilitycraft:crusher", x: 2, energy: 64000, exponent: 0 },
  { id: "3", family: "dorios:battery", block: "utilitycraft:battery_basic", x: 3, energy: 63999 },
];

it("matches one machine by kind or block, without adding machines together", () => {
  expect(world(machines, [{}, { target: "machine" }, { target: "generator", amount: 1e9 }, { target: "battery" }, { target: "machine", amount: 64001 },
    { blockId: "utilitycraft:crusher" }, { blockId: "utilitycraft:infuser" }, { blockId: "utilitycraft:infuser", ids: ["utilitycraft:infuser", "utilitycraft:crusher"] }]).done)
    .toEqual(["c0", "c1", "c2", "c5", "c7"]);
});

it("reads large amounts through their exponent", () => {
  const big = [{ ...machines[2], energy: 1_500_000, exponent: 6 }];
  expect(world(big, [{ amount: 1.5e12 }, { amount: 1.5e12 + 1 }]).done).toEqual(["c0"]);
});

it("respects range and dimension, and looks each group up once", () => {
  const far = [{ ...machines[1], x: 12 }];
  const { done, getEntities } = world(far, [{ target: "machine" }, { target: "machine", radius: 16 }, { target: "machine", radius: 16, amount: 1 }, { target: "machine", radius: 16, dimensionId: "minecraft:nether" }]);
  expect(done).toEqual(["c1", "c2"]);
  expect(getEntities).toHaveBeenCalledTimes(2);
});

it("does nothing without UtilityCraft or for machines without a score", () => {
  const { done, getEntities } = world(machines, [{}], false);
  expect(done).toEqual([]);
  expect(getEntities).not.toHaveBeenCalled();
  expect(world([{ ...machines[1], energy: undefined }], [{ amount: 1 }]).done).toEqual([]);
});

const tanks: Machine[] = [
  { id: "1", family: ["tank", "dorios:fluid_container"], block: "utilitycraft:basic_fluid_tank", x: 1, tags: ["fluid0Type:water"], scores: { fluid_0: 3000 } },
  { id: "2", typeId: "utilitycraft:infinite_tank", family: ["dorios:gas_container"], block: "utilitycraft:creative_hydrogen_tank", x: 2, tags: ["gas0Type:hydrogen_gas"], scores: { gas_0: 1e9, gasExp_0: 0 } },
  { id: "3", family: ["dorios:machine", "dorios:fluid_container", "dorios:gas_container"], block: "utilitycraft:electrolyzer", x: 3, energy: 5000,
    tags: ["other", "fluid0Type:water", "gas0Type:hydrogen_gas", "gas1Type:oxygen_gas"], scores: { fluid_0: 2500, gas_0: 2000, gas_1: 4, gasExp_1: 3 } },
];
const done = (...conditions: Record<string, unknown>[]) => world(tanks, conditions).done;

it("finds a liquid or gas by name, amount and kind of container", () => {
  const liquid = { resource: "liquid" }, gas = { resource: "gas" };
  expect(done({ ...liquid, content: "water", amount: 3000 }, { ...liquid, content: "lava", amount: 1 }, { ...liquid, content: "water", amount: 3001 })).toEqual(["c0"]);
  expect(done({ ...gas, content: "hydrogen", target: "tank" }, { ...gas, content: "hydrogen_gas", target: "tank" }, { ...gas, content: "oxygen", target: "tank", amount: 1 })).toEqual(["c0", "c1"]);
  expect(done({ ...liquid, target: "machine", amount: 2500 }, { ...liquid, target: "machine", amount: 2501 }, { ...liquid, target: "tank", amount: 3000 }, { ...liquid, target: "generator", amount: 1 })).toEqual(["c0", "c2"]);
  expect(done({ ...liquid, blockId: "utilitycraft:basic_fluid_tank", amount: 3000 }, { ...liquid, blockId: "utilitycraft:ultimate_fluid_tank", amount: 1 })).toEqual(["c0"]);
});

it("looks at each slot on its own and keeps liquids, gases and energy apart", () => {
  const machine = { target: "machine" };
  expect(done({ ...machine, resource: "gas", content: "oxygen", amount: 4000 }, { ...machine, resource: "gas", amount: 4001 }, { ...machine, resource: "gas", content: "water", amount: 1 },
    { ...machine, amount: 5000 }, { ...machine, amount: 5001 })).toEqual(["c0", "c3"]);
  expect(world([{ ...tanks[0], tags: [] }, { ...tanks[0], id: "4", scores: undefined }], [{ resource: "liquid", amount: 1 }]).done).toEqual([]);
});
