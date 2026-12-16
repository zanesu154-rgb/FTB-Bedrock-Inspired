import { describe, expect, it, vi } from "vitest";
import { nodeStatusSlot as previewSlot } from "../../src/export/statusBadge";
import { loadRuntime, mockContainer } from "./chest-harness";

class Stack {
  constructor(public typeId: string, public amount = 1) {}
  clone() { return new Stack(this.typeId, this.amount); }
}

function worldOf(properties: Map<string, string>) {
  const setDynamicProperty = vi.fn((key: string, value?: string) => {
    if (value === undefined) properties.delete(key);
    else properties.set(key, value);
  });
  return {
    properties,
    setDynamicProperty,
    world: {
      getDynamicProperty: (key: string) => properties.get(key),
      setDynamicProperty,
    },
  };
}

function setup(quests: Record<string, unknown>[], extra: { chapters?: Record<string, unknown>[]; sounds?: Record<string, unknown> } = {}) {
  const properties = new Map<string, string>();
  const { world, setDynamicProperty } = worldOf(properties);
  const store = loadRuntime<Record<string, any>>("progress/store.js", [
    "createProgressSnapshot", "transact", "unlocked", "rollRepeatable", "markCondition", "conditionState", "recordFor",
  ], { world });
  const prepared: any[] = quests.map(quest => ({ deps: [], rewards: [], ...quest }));
  const chapters = extra.chapters ?? [{ id: "ch", order: 1 }];
  const config = loadRuntime<{ indexCampaignEvents: (quests: unknown[], campaign?: unknown) => Record<string, unknown> }>(
    "config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });
  const campaign: Record<string, any> = {
    id: "book", progressMode: "solo", chapters, quests: prepared, sounds: extra.sounds,
    questsById: new Map(prepared.map(quest => [quest.id, quest])),
    successors: new Map(prepared.map(quest => [quest.id, [] as typeof prepared])),
  };
  for (const quest of prepared) for (const dep of quest.deps) campaign.successors.get(dep)?.push(quest);
  Object.assign(campaign, config.indexCampaignEvents(prepared, campaign));
  const toasts: string[] = [];
  const sounds: unknown[] = [];
  const messages: unknown[] = [];
  const conditions = loadRuntime<Record<string, any>>("conditions/index.js", ["creditEvent", "submit", "completeCondition", "inspect"], {
    world,
    createProgressSnapshot: store.createProgressSnapshot,
    conditionState: store.conditionState,
    markCondition: store.markCondition,
    rollRepeatable: store.rollRepeatable,
    transact: store.transact,
    unlocked: store.unlocked,
    autoClaim: vi.fn(),
    enqueueQuestToast: (_player: unknown, _campaign: unknown, quest: { id: string }) => { toasts.push(quest.id); return true; },
    playQuestSound: (_player: unknown, sound: unknown) => { sounds.push(sound); },
  });
  const player = {
    id: "p1", isValid: true, typeId: "minecraft:player", location: { x: 0, y: 80, z: 0 },
    dimension: { id: "minecraft:overworld" },
    sendMessage: (message: unknown) => messages.push(message),
    getDynamicProperty: world.getDynamicProperty,
    setDynamicProperty,
    getComponent: () => ({ container: mockContainer(9) }),
  };
  const scope = { owner: player, id: player.id, parts: ["solo", campaign.id] };
  const record = (id: string) => store.recordFor(scope, campaign.questsById.get(id));
  return { conditions, campaign, scope, player, store, toasts, sounds, messages, setDynamicProperty, record, properties };
}

const kill = (id: string, extra: Record<string, unknown> = {}) => ({
  id, conditions: [{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1 }], ...extra,
});

describe("locked progress", () => {
  it("tags the event index and treats a missing field as complete", () => {
    const h = setup([kill("open"), kill("later", { deps: ["open"] })]);
    const entry = h.campaign.events.get("kill:minecraft:zombie")[1];
    expect(entry.mode).toBe("complete");
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(h.record("later").complete).toBe(true);
    expect(h.toasts).toEqual(["open", "later"]);
    expect(h.messages).toEqual([]);
  });

  it("remembers progress without completing, then finishes the chain in one settlement", () => {
    const h = setup([
      kill("open"),
      kill("held", { deps: ["open"], lockedProgress: "remember", conditions: [{ id: "c", type: "kill", entityId: "minecraft:skeleton", count: 1 }] }),
    ]);
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:skeleton");
    expect(h.record("held").complete).toBe(false);
    expect(h.record("held").awaitingUnlock).toBe(true);
    expect(h.record("held").conditions.c).toEqual({ count: 1, done: true });
    expect(h.toasts).toEqual([]);
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(h.record("held").complete).toBe(true);
    expect(h.toasts).toEqual(["open", "held"]);
  });

  it("matches v1.1.0 when the quest is afterUnlock", () => {
    const h = setup([
      kill("open"),
      kill("later", { deps: ["open"], lockedProgress: "afterUnlock", conditions: [{ id: "c", type: "kill", entityId: "minecraft:skeleton", count: 1 }] }),
    ]);
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:skeleton");
    expect(h.record("later").conditions.c).toBeUndefined();
    expect(h.setDynamicProperty.mock.calls.some(call => String(call[0]).endsWith(":later"))).toBe(false);
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(h.record("later").complete).toBe(false);
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:skeleton");
    expect(h.record("later").complete).toBe(true);
  });

  it("folds overflow notices and plays each settlement sound once", () => {
    const orb = { source: "vanilla", id: "random.orb" };
    const chapter = { source: "vanilla", id: "random.levelup" };
    const h = setup(
      ["a", "b", "c", "d"].map(id => kill(id, { chapterId: "ch" })),
      { sounds: { questComplete: orb, chapterComplete: chapter } },
    );
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(h.toasts).toEqual(["a", "b", "c"]);
    expect(h.messages).toEqual([{ translate: "tzgq.ui.more_completed", with: ["1"] }]);
    expect(h.sounds).toEqual([chapter, orb]);
    for (const id of ["a", "b", "c", "d"]) expect(h.record(id).complete).toBe(true);
  });

  it("counts a locked chapter without finishing until the chapter unlocks", () => {
    const h = setup([
      kill("gate", { chapterId: "intro" }),
      kill("inside", { chapterId: "later" }),
    ], {
      chapters: [
        { id: "intro", order: 1 },
        { id: "later", order: 2, requires: { quests: ["gate"], mode: "all" } },
      ],
    });
    h.campaign.quests[1].lockedProgress = "complete";
    Object.assign(h.campaign, loadRuntime<{ indexCampaignEvents: (q: unknown[], c: unknown) => object }>(
      "config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } },
    ).indexCampaignEvents(h.campaign.quests, h.campaign));
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(h.record("inside").complete).toBe(true);
    expect(h.toasts).toContain("inside");
  });

  it("does not count a repeatable quest's later cycle while it is locked", () => {
    const h = setup([kill("again", { repeatable: { cooldownSec: 1 }, deps: ["gate"] }), kill("gate")]);
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(h.record("again").complete).toBe(true);
    const snap = h.store.createProgressSnapshot(h.scope, h.campaign);
    expect(h.store.rollRepeatable(h.scope, h.campaign, h.campaign.questsById.get("again"), snap, Date.now() + 5000)).toBe(true);
    h.campaign.questsById.get("again").deps = ["missing"];
    h.setDynamicProperty.mockClear();
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(h.record("again").cycle).toBe(1);
    expect(h.record("again").conditions.c).toBeUndefined();
    expect(h.setDynamicProperty.mock.calls.some(call => String(call[0]).endsWith(":again"))).toBe(false);
  });

  it("holds a ready submit until the quest unlocks, then toasts and accepts the items", () => {
    const h = setup([
      kill("gate"),
      { id: "pay", deps: ["gate"], conditions: [{ id: "item", type: "collect", itemId: "minecraft:oak_log", count: 2, consume: true }] },
    ]);
    const container = mockContainer(4);
    container.setItem(0, new Stack("minecraft:oak_log", 2) as never);
    h.player.getComponent = () => ({ container });
    const pay = h.campaign.questsById.get("pay");
    h.conditions.inspect(h.player, h.campaign, h.scope);
    expect(h.toasts).toEqual([]);
    expect(h.record("pay").readyToast).toBeUndefined();
    expect(h.conditions.submit(h.player, h.campaign, h.scope, pay, pay.conditions[0])).toBe("unavailable");
    expect(container.getItem(0)?.amount).toBe(2);

    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(h.toasts).not.toContain("pay");
    h.conditions.inspect(h.player, h.campaign, h.scope);
    expect(h.toasts).toContain("pay");
    expect(h.record("pay").readyToast).toBe(true);
    expect(container.getItem(0)?.amount).toBe(2);
    const snap = h.store.createProgressSnapshot(h.scope, h.campaign);
    expect(h.conditions.submit(h.player, h.campaign, h.scope, pay, pay.conditions[0], snap)).toBe("success");
    expect(container.getItem(0)).toBeUndefined();
    expect(snap.record("pay").complete).toBe(true);
    expect(h.toasts.filter((id: string) => id === "pay")).toEqual(["pay"]);
  });

  it("never submits items or checkmarks while locked, in every mode", () => {
    for (const lockedProgress of [undefined, "complete", "remember", "afterUnlock"] as const) {
      const h = setup([{
        id: "q", deps: ["gate"], lockedProgress,
        conditions: [
          { id: "item", type: "collect", itemId: "minecraft:oak_log", count: 1, consume: true },
          { id: "tick", type: "checkmark" },
        ],
      }]);
      const container = mockContainer(4);
      container.setItem(0, new Stack("minecraft:oak_log", 4) as never);
      h.player.getComponent = () => ({ container });
      const snap = h.store.createProgressSnapshot(h.scope, h.campaign);
      expect(h.conditions.submit(h.player, h.campaign, h.scope, h.campaign.quests[0], h.campaign.quests[0].conditions[0], snap)).toBe("unavailable");
      expect(h.conditions.submit(h.player, h.campaign, h.scope, h.campaign.quests[0], h.campaign.quests[0].conditions[1], snap)).toBe("unavailable");
      expect(container.getItem(0)?.amount).toBe(4);
      expect(h.record("q").complete).toBe(false);
    }
  });

  it("polls locked state conditions for complete and remember, and skips afterUnlock", () => {
    const h = setup([
      { id: "now", lockedProgress: "complete", conditions: [{ id: "c", type: "reach_height", y: 10, direction: "above" }] },
      { id: "later", deps: ["missing"], lockedProgress: "remember", conditions: [{ id: "c", type: "reach_height", y: 10, direction: "above" }] },
      { id: "old", deps: ["missing"], lockedProgress: "afterUnlock", conditions: [{ id: "c", type: "reach_height", y: 10, direction: "above" }] },
    ]);
    const campaigns = new Map([[h.campaign.id, h.campaign]]);
    const poll = loadRuntime<{ pollStep: (tick: number) => { checks: number } }>("conditions/pollCore.js", ["pollStep"], {
      system: { currentTick: 100 },
      world: { getAllPlayers: () => [h.player], getDynamicProperty: h.player.getDynamicProperty, setDynamicProperty: h.player.setDynamicProperty },
      campaigns,
      completeCondition: h.conditions.completeCondition,
      conditionState: h.store.conditionState,
      createProgressSnapshot: h.store.createProgressSnapshot,
      rollRepeatable: h.store.rollRepeatable,
      scopeFor: () => h.scope,
      unlocked: h.store.unlocked,
    });
    const step = poll.pollStep(100);
    expect(step.checks).toBe(2);
    expect(h.record("now").complete).toBe(true);
    expect(h.record("later").complete).toBe(false);
    expect(h.record("later").conditions.c).toEqual({ count: 1, done: true });
    expect(h.record("old").conditions.c).toBeUndefined();
  });

  it("draws an hourglass on a locked quest that is waiting", () => {
    const { nodeStatusSlot } = loadRuntime<{ nodeStatusSlot: (shape: string, state: string, adornment?: string) => string }>(
      "ui/chestSlots.js", ["nodeStatusSlot"], {});
    const text = nodeStatusSlot("normal", "locked", "hourglass");
    expect(text).toBe(previewSlot("normal", "locked", "hourglass"));
    expect(text.startsWith("h|")).toBe(true);
    expect(text).toContain("|hourglass|");
  });
});

describe("nearby block polling", () => {
  const nearby = { id: "c", type: "nearby_block", blockId: "minecraft:stone", radius: 8, count: 1 };
  function start(h: ReturnType<typeof setup>, players: typeof h.player[]) {
    const gate = loadRuntime<Record<string, unknown>>("conditions/poll.js", ["pollEligibility"], { unlocked: h.store.unlocked });
    let step!: () => void;
    const system = { currentTick: 0, runInterval(fn: () => void) { step = fn; } };
    class BlockVolume { constructor(public from: unknown, public to: unknown) {} }
    const deps = { ...h.store, ...h.conditions, ...gate, system, world: { getAllPlayers: () => players },
      BlockVolume, campaigns: new Map([[h.campaign.id, h.campaign]]), activeBountyCampaign: () => undefined, scopeFor: () => h.scope };
    const { startNearby } = loadRuntime<{ startNearby: (gate: unknown) => void }>("conditions/nearbyBlock.js", ["startNearby"], deps);
    startNearby(gate.pollEligibility);
    return (tick: number) => { system.currentTick = tick; step(); };
  }

  it("checks the inclusive cube once per group, ignoring unloaded regions and other dimensions", () => {
    const ids = ["minecraft:stone", "ms:altar"];
    const h = setup([1, 2].map(count => ({ id: "q" + count, conditions: [{ ...nearby, count, ids, dimensionId: "ms:world" }] })));
    let matches = 1;
    const getBlocks = vi.fn(() => ({ getBlockLocationIterator: () => Array(matches).fill({}) }))
      .mockImplementationOnce(() => { throw new Error("UnloadedChunksError"); });
    const dimension = { id: "minecraft:overworld", getBlocks };
    const tick = start(h, [{ ...h.player, location: { x: -0.2, y: 80.7, z: 1 }, dimension }]);
    tick(0);
    expect(getBlocks).not.toHaveBeenCalled();
    dimension.id = "ms:world";
    tick(60);
    expect(getBlocks).toHaveBeenCalledWith({ from: { x: -9, y: 72, z: -7 }, to: { x: 7, y: 88, z: 9 } }, { includeTypes: ids }, false);
    expect(h.record("q1").complete).toBeFalsy();
    tick(119);
    expect(getBlocks).toHaveBeenCalledTimes(1);
    tick(120);
    expect(h.record("q1").complete).toBe(true);
    expect(h.record("q2").complete).toBeFalsy();
    matches++;
    tick(180);
    expect(h.record("q2").complete).toBe(true);
    tick(240);
    expect(getBlocks).toHaveBeenCalledTimes(3);
  });

  it("limits all players to one 4913-cell query per tick and resumes fairly", () => {
    const h = setup([{ id: "q", conditions: [nearby, { ...nearby, id: "d", blockId: "minecraft:dirt" }] }]);
    const calls: string[] = [];
    const tick = start(h, ["a", "b"].map(id => ({ ...h.player, id, dimension: { ...h.player.dimension,
      getBlocks(_: unknown, filter: { includeTypes: string[] }) {
        calls.push(id + filter.includeTypes[0]);
        return { getBlockLocationIterator: () => [] };
      } } })));
    for (let i = 0; i < 60; i++) {
      tick(i);
      expect(calls.length).toBe(Math.min(i + 1, 4));
    }
    expect(calls).toEqual(["aminecraft:stone", "bminecraft:stone", "aminecraft:dirt", "bminecraft:dirt"]);
  });

  it.each(["complete", "remember", "afterUnlock"])("honors %s before and after unlocking", lockedProgress => {
    const h = setup([kill("open"), { id: "held", deps: ["open"], lockedProgress, conditions: [nearby] }]);
    const getBlocks = vi.fn(() => ({ getBlockLocationIterator: () => [{}] }));
    const dimension = { ...h.player.dimension, getBlocks };
    const tick = start(h, [{ ...h.player, dimension }]);
    tick(0);
    expect(getBlocks).toHaveBeenCalledTimes(lockedProgress === "afterUnlock" ? 0 : 1);
    expect(!!h.record("held").complete).toBe(lockedProgress === "complete");
    h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
    expect(!!h.record("held").complete).toBe(lockedProgress !== "afterUnlock");
    tick(60);
    expect(h.record("held").complete).toBe(true);
    expect(getBlocks).toHaveBeenCalledTimes(1);
  });
});

it("shares structure discoveries without crediting afterUnlock or a tighter radius retroactively", () => {
  const entry = (id: string, lockedProgress: string, radius = 32) => ({
    id, deps: ["open"], lockedProgress, conditions: [{ id: "c", type: "enter_structure", structureId: "ms:ruin", radius }],
  });
  const h = setup([kill("open"), entry("direct", "complete"), entry("held", "remember"), entry("fresh", "afterUnlock"), entry("near", "complete", 16)]);
  const api = loadRuntime<Record<string, any>>("conditions/structures.js", ["inspectStructures", "entries"], {
    ...h.store, activeBountyCampaign: () => undefined, scopeFor: () => h.scope, completeCondition: h.conditions.completeCondition,
  });
  const placements = { "ms:ruin": { dimensionId: "minecraft:overworld", salt: 18270107, spacing: 24, separation: 8 } };
  const { pollEligibility } = loadRuntime<Record<string, unknown>>("conditions/poll.js", ["pollEligibility"], h.store);
  const poll = () => api.inspectStructures(h.player, [[h.campaign, api.entries(h.campaign)]], placements, "-912345678901234567", pollEligibility);
  h.player.location = { x: -612, y: 40, z: 1336 };
  poll();
  expect(h.record("direct").complete).toBe(true);
  expect(h.record("held").awaitingUnlock).toBe(true);
  expect(h.record("fresh").conditions.c).toBeUndefined();
  expect(h.record("near").complete).toBe(false);
  expect([...h.properties.keys()].filter(key => key.startsWith("tzgq:found:"))).toHaveLength(1);
  h.player.location.x = 100;
  h.conditions.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie");
  poll();
  expect(h.record("held").complete).toBe(true);
  expect(h.record("fresh").complete).toBe(false);
  h.player.location.x = -632;
  poll();
  expect(h.record("fresh").complete).toBe(true);
  expect(h.record("near").complete).toBe(true);
});
