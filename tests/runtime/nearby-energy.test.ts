import { expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";

type Machine = { id: string; family: string; block: string; x: number; energy?: number; exponent?: number };

function world(machines: Machine[], conditions: Record<string, unknown>[], boards = true) {
  const quest = { id: "q", chapterId: "ch", conditions: conditions.map((condition, i) => ({ id: "c" + i, type: "nearby_energy", radius: 8, amount: 64000, target: "any", ...condition })) };
  const campaign = { id: "book", quests: [quest] };
  const done = new Set<string>();
  const entities = machines.map(machine => ({ ...machine, location: { x: machine.x, y: 0, z: 0 } }));
  const score = (key: "energy" | "exponent") => ({ getScore: (entity: Machine) => { if (entity[key] === undefined) throw Error("no score"); return entity[key]; } });
  const getEntities = vi.fn(({ maxDistance, families }: { maxDistance: number; families: string[] }) =>
    entities.filter(entity => entity.x <= maxDistance && families.every(family => entity.family === family)));
  const player = { id: "p", isValid: true, location: { x: 0, y: 0, z: 0 }, dimension: { id: "minecraft:overworld", getEntities,
    getBlock: (at: { x: number }) => ({ typeId: entities.find(entity => entity.location.x === at.x)!.block }) } };
  let step = () => {};
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const api = loadRuntime<{ startEnergy: (gate: unknown) => void }>("conditions/nearbyEnergy.js", ["startEnergy"], {
    world: { getAllPlayers: () => [player], scoreboard: { getObjective: (name: string) => boards ? score(name === "energy" ? "energy" : "exponent") : undefined } },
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
