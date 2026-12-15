import { describe, expect, it, vi } from "vitest";
import { ItemStack, loadRuntime } from "./chest-harness";

function place(dimensionId: string, x: number, y: number, z: number, getBiome?: (location: object) => { id: string }) {
  return { dimensionId, x, y, z, dimension: { id: dimensionId, getBiome } };
}

function harness(conditions: Record<string, unknown>[], extra: { getTimeOfDay?: () => number; deps?: string[]; lockedProgress?: string } = {}) {
  const properties = new Map<string, string>();
  const setDynamicProperty = vi.fn((key: string, value?: string) => {
    if (value === undefined) properties.delete(key);
    else properties.set(key, value);
  });
  const world = { getDynamicProperty: (key: string) => properties.get(key), setDynamicProperty, getTimeOfDay: extra.getTimeOfDay ?? (() => 0) };
  const { indexCampaignEvents } = loadRuntime<{
    indexCampaignEvents: (quests: unknown[]) => Record<string, unknown>;
  }>("config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });
  const quest = {
    id: "q1", chapterId: "ch", deps: extra.deps ?? [], rewards: [], lockedProgress: extra.lockedProgress, conditions,
  };
  const indexed = indexCampaignEvents([quest]);
  const campaign = {
    id: "main", progressMode: "solo", quests: [quest], questsById: new Map([[quest.id, quest]]),
    successors: new Map([[quest.id, []]]), chapters: [], ...indexed,
  };
  const store = loadRuntime<{
    createProgressSnapshot: (...args: unknown[]) => unknown;
    conditionState: (...args: unknown[]) => { count: number; done: boolean };
    markCondition: (...args: unknown[]) => void;
    rollRepeatable: (...args: unknown[]) => void;
    transact: (...args: unknown[]) => unknown;
    unlocked: (...args: unknown[]) => boolean;
    recordFor: (...args: unknown[]) => { complete: boolean; conditions: Record<string, { count: number; done: boolean }> };
  }>("progress/store.js", [
    "createProgressSnapshot", "conditionState", "markCondition", "rollRepeatable", "transact", "unlocked", "recordFor",
  ], { world });
  const conditionsMod = loadRuntime<{
    creditEvent: (...args: unknown[]) => number;
    creditKill: (...args: unknown[]) => number;
    eventPlace: (...args: unknown[]) => unknown;
  }>("conditions/index.js", ["creditEvent", "creditKill", "eventPlace"], {
    createProgressSnapshot: store.createProgressSnapshot,
    conditionState: store.conditionState,
    markCondition: store.markCondition,
    rollRepeatable: store.rollRepeatable,
    transact: store.transact,
    unlocked: store.unlocked,
    autoClaim: () => {},
    world,
  });
  const player = {
    id: "player-1", isValid: true, typeId: "minecraft:player",
    dimension: { id: "minecraft:overworld" },
    location: { x: 1, y: 2, z: 3 },
    getDynamicProperty: world.getDynamicProperty,
    setDynamicProperty,
  };
  const scope = { owner: player, id: player.id, parts: ["solo", campaign.id] };
  return {
    ...conditionsMod, player, campaign, scope, setDynamicProperty,
    record: () => store.recordFor(scope, quest),
  };
}

describe("when runtime", () => {
  it("counts a matching dimension and skips a mismatch without throwing", () => {
    const h = harness([{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 2, when: { dimension: "minecraft:nether" } }]);
    h.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie", undefined, place("minecraft:overworld", 0, 64, 0));
    expect(h.record().conditions.c).toBeUndefined();
    h.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie", undefined, place("minecraft:nether", 0, 64, 0));
    expect(h.record().conditions.c).toEqual({ count: 1, done: false });
  });

  it("uses the dead entity, the block, and the player as the three location sources", () => {
    const kill = harness([{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:the_end" } }]);
    const dead = { isValid: true, typeId: "minecraft:zombie", dimension: { id: "minecraft:the_end" }, location: { x: 9, y: 9, z: 9 }, getComponent: () => undefined };
    kill.creditKill(kill.campaign, kill.scope, "minecraft:zombie", { ...kill.player, dimension: { id: "minecraft:overworld" }, location: { x: 0, y: 0, z: 0 } }, dead);
    expect(kill.record().conditions.c).toEqual({ count: 1, done: true });

    const broken = harness([{ id: "c", type: "break_block", blockId: "minecraft:stone", count: 1, when: { height: { min: 10, max: 12 } } }]);
    const at = broken.eventPlace({ id: "minecraft:overworld" }, { x: 0, y: 11, z: 0 });
    broken.creditEvent(broken.player, broken.campaign, broken.scope, "break_block", "minecraft:stone", undefined, at);
    expect(broken.record().conditions.c).toEqual({ count: 1, done: true });
    const low = harness([{ id: "c", type: "break_block", blockId: "minecraft:stone", count: 1, when: { height: { min: 10, max: 12 } } }]);
    low.creditEvent(low.player, low.campaign, low.scope, "break_block", "minecraft:stone", undefined, low.eventPlace({ id: "minecraft:overworld" }, { x: 0, y: 9, z: 0 }));
    expect(low.record().conditions.c).toBeUndefined();

    const used = harness([{ id: "c", type: "use_item", itemId: "minecraft:bow", count: 1, when: { area: { dimensionId: "minecraft:overworld", min: [0, 0, 0], max: [2, 3, 4] } } }]);
    used.creditEvent(used.player, used.campaign, used.scope, "use_item", "minecraft:bow", undefined, used.eventPlace(used.player.dimension, used.player.location));
    expect(used.record().conditions.c).toEqual({ count: 1, done: true });

    const talk = harness([{ id: "c", type: "interact_entity", entityId: "minecraft:villager", count: 1, when: { dimension: "minecraft:overworld" } }]);
    const entity = { dimension: { id: "minecraft:nether" }, location: { x: 50, y: 50, z: 50 } };
    talk.creditEvent(talk.player, talk.campaign, talk.scope, "interact_entity", "minecraft:villager", undefined, talk.eventPlace(talk.player.dimension, talk.player.location));
    expect(talk.record().conditions.c).toEqual({ count: 1, done: true });
    expect(entity.dimension.id).toBe("minecraft:nether");
  });

  it("reads the biome once per event and ignores a thrown getBiome only for biome constraints", () => {
    const getBiome = vi.fn(() => ({ id: "minecraft:hell" }));
    const shared = place("minecraft:nether", 1, 70, 1, getBiome);
    const both = harness([
      { id: "a", type: "kill", entityId: "minecraft:zombie", count: 1, when: { biome: ["minecraft:hell"] } },
      { id: "b", type: "kill", entityId: "minecraft:zombie", count: 1, when: { biome: ["minecraft:hell", "minecraft:soul_sand_valley"] } },
    ]);
    both.creditEvent(both.player, both.campaign, both.scope, "kill", "minecraft:zombie", undefined, shared);
    expect(getBiome).toHaveBeenCalledTimes(1);
    expect(both.record().conditions.a.count).toBe(1);
    expect(both.record().conditions.b.count).toBe(1);

    const none = harness([{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:nether" } }]);
    const unused = vi.fn(() => ({ id: "minecraft:hell" }));
    none.creditEvent(none.player, none.campaign, none.scope, "kill", "minecraft:zombie", undefined, place("minecraft:nether", 0, 64, 0, unused));
    expect(unused).not.toHaveBeenCalled();

    const thrown = vi.fn(() => { throw new Error("unloaded"); });
    const mixed = harness([
      { id: "dim", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:nether" } },
      { id: "bio", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:nether", biome: ["minecraft:hell"] } },
    ]);
    mixed.creditEvent(mixed.player, mixed.campaign, mixed.scope, "kill", "minecraft:zombie", undefined, place("minecraft:nether", 0, 64, 0, thrown));
    expect(mixed.record().conditions.dim).toEqual({ count: 1, done: true });
    expect(mixed.record().conditions.bio).toBeUndefined();
  });

  it("treats 0 and 12999 as day, and 13000 and 23999 as night", () => {
    for (const [tick, time, counted] of [[0, "day", true], [12999, "day", true], [13000, "day", false], [23999, "night", true], [13000, "night", true], [0, "night", false]] as const) {
      const h = harness([{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: { time } }], { getTimeOfDay: () => tick });
      h.creditEvent(h.player, h.campaign, h.scope, "kill", "minecraft:zombie", undefined, place("minecraft:overworld", 0, 64, 0));
      expect(h.record().conditions.c?.count ?? 0, `${tick} ${time}`).toBe(counted ? 1 : 0);
    }
  });

  it("does not write progress for a locked or completed condition", () => {
    const locked = harness([{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:overworld" } }], { deps: ["gate"], lockedProgress: "afterUnlock" });
    locked.creditEvent(locked.player, locked.campaign, locked.scope, "kill", "minecraft:zombie", undefined, place("minecraft:overworld", 0, 64, 0));
    expect(locked.setDynamicProperty).not.toHaveBeenCalled();

    const done = harness([{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:overworld" } }]);
    done.creditEvent(done.player, done.campaign, done.scope, "kill", "minecraft:zombie", undefined, place("minecraft:overworld", 0, 64, 0));
    done.setDynamicProperty.mockClear();
    done.creditEvent(done.player, done.campaign, done.scope, "kill", "minecraft:zombie", undefined, place("minecraft:overworld", 0, 64, 0));
    expect(done.setDynamicProperty).not.toHaveBeenCalled();
    expect(done.record().conditions.c).toEqual({ count: 1, done: true });
  });

  it("skips a dead entity that throws, still counts kills without when, and judges when by the killer", () => {
    const plain = harness([{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1 }]);
    let reads = 0;
    const unreadable = {
      isValid: true,
      get location() { reads += 1; throw new Error("invalid entity"); },
      get dimension() { reads += 1; throw new Error("invalid entity"); },
    };
    plain.creditKill(plain.campaign, plain.scope, "minecraft:zombie", plain.player, unreadable);
    expect(reads).toBe(0);
    expect(plain.record().conditions.c).toEqual({ count: 1, done: true });

    const killer = { ...plain.player, dimension: { id: "minecraft:nether" }, location: { x: 4, y: 70, z: 5 } };
    const mixed = harness([
      { id: "plain", type: "kill", entityId: "minecraft:zombie", count: 1 },
      { id: "where", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:nether" } },
    ]);
    mixed.creditKill(mixed.campaign, mixed.scope, "minecraft:zombie", killer, unreadable);
    expect(mixed.record().conditions.plain).toEqual({ count: 1, done: true });
    expect(mixed.record().conditions.where).toEqual({ count: 1, done: true });

    const elsewhere = harness([
      { id: "plain", type: "kill", entityId: "minecraft:zombie", count: 1 },
      { id: "where", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:the_end" } },
    ]);
    elsewhere.creditKill(elsewhere.campaign, elsewhere.scope, "minecraft:zombie", killer, unreadable);
    expect(elsewhere.record().conditions.plain).toEqual({ count: 1, done: true });
    expect(elsewhere.record().conditions.where).toBeUndefined();
  });

  it("computes a block, item, or interaction place only when a condition has when", () => {
    const cases = [
      { type: "break_block", target: "minecraft:stone", condition: { id: "c", type: "break_block", blockId: "minecraft:stone", count: 1 } },
      { type: "place_block", target: "minecraft:stone", condition: { id: "c", type: "place_block", blockId: "minecraft:stone", count: 1 } },
      { type: "use_item", target: "minecraft:bow", condition: { id: "c", type: "use_item", itemId: "minecraft:bow", count: 1 } },
      { type: "interact_entity", target: "minecraft:villager", condition: { id: "c", type: "interact_entity", entityId: "minecraft:villager", count: 1 } },
    ] as const;
    for (const entry of cases) {
      const idle = harness([entry.condition]);
      const unread = vi.fn(() => { throw new Error("should not read"); });
      idle.creditEvent(idle.player, idle.campaign, idle.scope, entry.type, entry.target, undefined, unread);
      expect(unread, entry.type).not.toHaveBeenCalled();
      expect(idle.record().conditions.c.count).toBe(1);
    }
    const scoped = harness([{ id: "c", type: "break_block", blockId: "minecraft:stone", count: 1, when: { height: { min: 1, max: 3 } } }]);
    const read = vi.fn(() => place("minecraft:overworld", 0, 2, 0));
    scoped.creditEvent(scoped.player, scoped.campaign, scoped.scope, "break_block", "minecraft:stone", undefined, read);
    expect(read).toHaveBeenCalledTimes(1);
    expect(scoped.record().conditions.c).toEqual({ count: 1, done: true });
  });

  it("uses the shared eventPlace from main.js only when a subscribed condition has when", () => {
    const idlePlace = vi.fn();
    const idle = listen([{ id: "c", type: "break_block", blockId: "minecraft:stone", count: 1 }], idlePlace);
    idle.listeners.playerBreakBlock({
      player: idle.player,
      brokenBlockPermutation: { type: { id: "minecraft:stone" } },
      block: { get location() { throw new Error("block"); }, get dimension() { throw new Error("block"); } },
    });
    expect(idlePlace).not.toHaveBeenCalled();
    expect(idle.record().conditions.c.count).toBe(1);

    const usedPlace = vi.fn(() => place("minecraft:overworld", 0, 8, 0));
    const used = listen([{ id: "c", type: "place_block", blockId: "minecraft:stone", count: 1, when: { height: { min: 8, max: 8 } } }], usedPlace);
    used.listeners.playerPlaceBlock({
      player: used.player,
      block: { typeId: "minecraft:stone", dimension: { id: "minecraft:overworld" }, location: { x: 0, y: 8, z: 0 } },
    });
    expect(usedPlace).toHaveBeenCalledTimes(1);
    expect(used.record().conditions.c).toEqual({ count: 1, done: true });
  });
});

function listen(conditions: Record<string, unknown>[], eventPlace: (...args: unknown[]) => unknown) {
  const h = harness(conditions);
  const listeners: Record<string, (event: Record<string, unknown>) => void> = {};
  const signal = (name: string) => ({ subscribe: (cb: (event: Record<string, unknown>) => void) => { listeners[name] = cb; } });
  const system = { currentTick: 1, beforeEvents: { startup: signal("startup") }, run: (fn: () => void) => fn() };
  loadRuntime("main.js", [], {
    ItemStack,
    buildId: "test",
    grantStarterBook: false,
    campaigns: new Map([[h.campaign.id, h.campaign]]),
    creditEvent: h.creditEvent,
    creditKill: h.creditKill,
    inspect: () => {},
    eventPlace,
    scopeFor: () => h.scope,
    editTeam: () => {},
    invalidateQuestBook: () => {},
    trackQuestBooks: () => {},
    ui: (key: string) => key,
    system,
    world: { afterEvents: Object.fromEntries([
      "entityDie", "playerBreakBlock", "playerPlaceBlock", "playerInteractWithEntity",
      "itemStartUse", "itemUse", "itemCompleteUse", "itemStopUse", "itemReleaseUse",
      "playerInventoryItemChange", "playerLeave", "playerDimensionChange", "playerSpawn",
    ].map(name => [name, signal(name)])) },
  });
  return { ...h, listeners };
}
