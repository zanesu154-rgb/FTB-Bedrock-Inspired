import { expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";
import { parseStructures } from "../../src/editor/structureCatalog";

const placement = { salt: 18270107, spacing: 24, separation: 8, spread_type: "linear", dimensionId: "minecraft:overworld" };
function runtime(deps: Record<string, unknown> = {}) {
  return loadRuntime<Record<string, any>>("conditions/structures.js",
    ["regionCenter", "nearestDistance", "matchesBiome", "startStructurePolling", "inspectStructures", "entries"], {
      BlockVolume: class { constructor(public from: unknown) {} }, activeBountyCampaign: () => undefined, ...deps,
    });
}

// Independently evaluated with java.util.Random.nextInt(16) / nextInt(13).
it.each([["linear", 8, -632, 1336], ["triangular", 8, -616, 1224],
  ["linear", 11, -632, 1320], ["triangular", 11, -616, 1272]])("matches fixed %s centers, separation %i", (spread_type, separation, x, z) => {
  expect(runtime().regionCenter("-912345678901234567", { ...placement, separation, spread_type }, -2, 3)).toEqual({ x, z });
});

it("tests inclusion, exclusion and any-of at the candidate, ignoring vertical distance", () => {
  const id = "test:ruin";
  const rules = [{ any_of: [{ test: "is_biome", value: "test:grove" }, { test: "has_biome_tag", value: "cold" }] },
    { test: "has_biome_tag", operator: "!=", value: "ocean" }];
  const parsed = parseStructures([{ "minecraft:structure_set": { placement: { ...placement, type: "minecraft:random_spread" }, structures: [{ structure: id }] } },
    { "minecraft:jigsaw": { description: { identifier: id }, biome_filters: [{ all_of: rules }] } }], { name: "Test" }, () => ({}));
  const p = parsed[id].placement, tags = new Set<string>();
  const getBiome = vi.fn(() => ({ id: "test:grove" }));
  const dimension = { getBiome, containsBiomes: (_: unknown, filter: { includeTags: string[] }) => tags.has(filter.includeTags[0]) };
  const distance = (offset = 32) => runtime().nearestDistance("-912345678901234567", p, dimension, { x: -632 + offset, z: 1336, y: 255 }, 32);
  expect(distance()).toBe(32);
  expect(getBiome).toHaveBeenCalledWith({ x: -632, y: 255, z: 1336 });
  expect(distance(33)).toBe(Infinity);
  getBiome.mockReturnValue({ id: "test:other" });
  expect(distance()).toBe(Infinity);
  tags.add("cold");
  expect(distance()).toBe(32);
  tags.add("ocean");
  expect(distance()).toBe(Infinity);
  getBiome.mockImplementation(() => { throw Error("unloaded"); });
  expect(distance()).toBe(Infinity);
});

it("staggered checks ignore other dimensions, completed tasks and offline players", () => {
  const players = ["a", "b", "done", "offline", "other"].map(id => ({
    id, isValid: id !== "offline", dimension: { id: id === "other" ? "ms:other" : placement.dimensionId },
    location: { x: -632, z: 1336, y: 50 }, getDynamicProperty: () => undefined, setDynamicProperty: vi.fn(),
  }));
  const condition = { type: "enter_structure", structureId: "test:ruin" };
  const system = { runInterval: vi.fn(), runTimeout: vi.fn() };
  const completeCondition = vi.fn();
  const api = runtime({ system, completeCondition, world: { getAllPlayers: () => players, seed: "-912345678901234567" },
    config: { structures: { "test:ruin": placement } }, campaigns: new Map([["main", { quests: [{ conditions: [condition] }] }]]),
    scopeFor: (player: unknown) => player, rollRepeatable: vi.fn(), conditionState: () => ({}),
    createProgressSnapshot: (player: { id: string }) => ({ record: () => ({ complete: player.id === "done" }) }) });
  api.startStructurePolling(() => "reuse");
  const [round, ticks] = system.runInterval.mock.calls[0];
  expect(ticks).toBe(60);
  round();
  expect(system.runTimeout.mock.calls.map(call => call[1])).toEqual([1, 2, 3, 4, 5]);
  for (const [run] of system.runTimeout.mock.calls) run();
  expect(completeCondition.mock.calls.map(call => call[0].id)).toEqual(["a", "b"]);
});
