import { tameScript } from "../../src/export/mcaddon";
import { describe, expect, it, vi } from "vitest";
import { questConfigSchema as configSchema } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { prototypeSkin } from "../../src/skin/vanilla-icons";
import { detailLanguage, questDetailUi } from "../../src/export/detailUi";
import { ItemStack, loadRuntime } from "./chest-harness";

function makeConfig(conditions: unknown[]) {
  return {
    schemaVersion: 2,
    campaigns: [{
      id: "main",
      titleKey: "t.main",
      progressMode: "solo",
      chapters: [{
        id: "ch1",
        titleKey: "t.ch1",
        icon: "book",
        order: 1,
        pages: [{ id: "p1", width: 158, height: 120 }],
      }],
      quests: [{
        id: "q1",
        chapterId: "ch1",
        pageId: "p1",
        x: 20,
        y: 20,
        titleKey: "t.q1",
        descriptionKey: "d.q1",
        icon: "book",
        deps: [],
        conditions,
        rewards: [],
      }],
    }],
  };
}

describe("event conditions schema & validation", () => {
  it("accepts valid break_block, place_block, interact_entity, use_item, and kill(family) conditions", () => {
    const parsed = configSchema.safeParse(makeConfig([
      { id: "c1", type: "break_block", blockId: "minecraft:oak_log", count: 4 },
      { id: "c2", type: "place_block", blockId: "minecraft:stone", count: 2 },
      { id: "c3", type: "interact_entity", entityId: "minecraft:villager_v2", count: 1 },
      { id: "c4", type: "use_item", itemId: "minecraft:ender_pearl", count: 3 },
      { id: "c5", type: "kill", family: "undead", count: 5 },
      { id: "c6", type: "kill", entityId: "minecraft:zombie", count: 2 },
    ]));
    expect(parsed.success).toBe(true);
  });

  it("rejects invalid counts and invalid resource IDs on new conditions", () => {
    expect(configSchema.safeParse(makeConfig([
      { id: "c1", type: "break_block", blockId: "minecraft:oak_log", count: 0 },
    ])).success).toBe(false);
    expect(configSchema.safeParse(makeConfig([
      { id: "c2", type: "place_block", blockId: "not_a_resource", count: 1 },
    ])).success).toBe(false);
    expect(configSchema.safeParse(makeConfig([
      { id: "c3", type: "interact_entity", entityId: "Bad:Id", count: 1 },
    ])).success).toBe(false);
    expect(configSchema.safeParse(makeConfig([
      { id: "c4", type: "use_item", itemId: "minecraft:apple", count: -1 },
    ])).success).toBe(false);
  });

  it("enforces mutual exclusion and syntax on kill entityId vs family", () => {
    const both = configSchema.safeParse(makeConfig([
      { id: "c1", type: "kill", entityId: "minecraft:zombie", family: "undead", count: 1 },
    ]));
    expect(both.success).toBe(false);
    if (!both.success) expect(both.error.issues.some(i => i.path.includes("family"))).toBe(true);

    const neither = configSchema.safeParse(makeConfig([
      { id: "c1", type: "kill", count: 1 },
    ]));
    expect(neither.success).toBe(false);
    if (!neither.success) expect(neither.error.issues.some(i => i.path.includes("entityId"))).toBe(true);

    const badFamily = configSchema.safeParse(makeConfig([
      { id: "c1", type: "kill", family: "Undead Monster", count: 1 },
    ]));
    expect(badFamily.success).toBe(false);
    if (!badFamily.success) expect(badFamily.error.issues.some(i => i.path.includes("family"))).toBe(true);

    const tooLong = configSchema.safeParse(makeConfig([
      { id: "c1", type: "kill", family: "a".repeat(65), count: 1 },
    ]));
    expect(tooLong.success).toBe(false);

    // Editor-level validate also reports field-targeted issues.
    const ctx = { lang: { en_US: {}, zh_CN: {} }, skin: prototypeSkin() };
    const rawBoth = makeConfig([{ id: "c1", type: "kill", entityId: "minecraft:zombie", family: "undead", count: 1 }]);
    const issuesBoth = validate(rawBoth as never, ctx);
    expect(issuesBoth.some(i => i.code === "kill.target" && i.loc?.field === "conditions.0.family")).toBe(true);

    const rawNeither = makeConfig([{ id: "c1", type: "kill", count: 1 }]);
    const issuesNeither = validate(rawNeither as never, ctx);
    expect(issuesNeither.some(i => i.code === "kill.target" && i.loc?.field === "conditions.0.entityId")).toBe(true);
  });

  it("renders detail language and icons for new event conditions and kill.family", () => {
    const parsed = configSchema.parse(makeConfig([
      { id: "c1", type: "break_block", blockId: "minecraft:oak_log", count: 4 },
      { id: "c2", type: "place_block", blockId: "minecraft:stone", count: 2 },
      { id: "c3", type: "interact_entity", entityId: "minecraft:zombie", count: 1 },
      { id: "c4", type: "use_item", itemId: "minecraft:ender_pearl", count: 3 },
      { id: "c5", type: "kill", family: "undead", count: 5 },
    ]));
    const quest = parsed.campaigns[0].quests[0];
    const lang = detailLanguage([{ id: quest.id, quest }], {
      en_US: {
        "tzgq.ui.break_block": "Break %2 %1",
        "tzgq.ui.place_block": "Place %2 %1",
        "tzgq.ui.interact_entity": "Interact with %1 x%2",
        "tzgq.ui.use_item": "Use %1 x%2",
        "tzgq.ui.kill_family": "Defeat %2 %1",
      },
      zh_CN: {
        "tzgq.ui.break_block": "破坏 %2 个 %1",
        "tzgq.ui.place_block": "放置 %2 个 %1",
        "tzgq.ui.interact_entity": "与 %1 交互 %2 次",
        "tzgq.ui.use_item": "使用 %1 %2 次",
        "tzgq.ui.kill_family": "击杀 %2 只 %1 家族实体",
      },
    });
    expect(lang.zh_CN["tzgq.detail.q1.condition.0"]).toContain("破坏 4 个");
    expect(lang.zh_CN["tzgq.detail.q1.condition.1"]).toContain("放置 2 个");
    expect(lang.zh_CN["tzgq.detail.q1.condition.2"]).toContain("交互 1 次");
    expect(lang.zh_CN["tzgq.detail.q1.condition.3"]).toContain("使用");
    expect(lang.zh_CN["tzgq.detail.q1.condition.4"]).toBe("击杀 5 只 亡灵 家族实体");
    expect(lang.en_US["tzgq.detail.q1.condition.4"]).toBe("Defeat 5 Undead");

    const ui = JSON.stringify(questDetailUi(quest, quest.id, 10, lang));
    expect(ui).toContain("textures/items/iron_sword");
    expect(ui).toContain("textures/items/ender_pearl");
  });
});

function createRuntimeHarness(campaignSpec: {
  modern?: boolean;
  id?: string;
  progressMode?: "solo" | "team";
  quests: Array<{
    id: string;
    dependencies?: string[];
    autoClaim?: boolean;
    lockedProgress?: string;
    conditions: Record<string, unknown>[];
    rewards?: Record<string, unknown>[];
  }>;
}) {
  const properties = new Map<string, string>();
  const getDynamicProperty = vi.fn((key: string) => properties.get(key));
  const setDynamicProperty = vi.fn((key: string, value?: string) => {
    if (value === undefined) properties.delete(key);
    else properties.set(key, value);
  });
  const world = { getDynamicProperty, setDynamicProperty };

  const { indexCampaignEvents } = loadRuntime<{
    indexCampaignEvents: (quests: unknown[]) => {
      events: Map<string, unknown[]>;
      killFamilies: Set<string>;
      kills: Map<string, unknown[]>;
    };
  }>("config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });

  const quests = campaignSpec.quests.map(q => ({
    deps: q.dependencies ?? [],
    rewards: [],
    ...q,
  }));
  const questsById = new Map(quests.map(q => [q.id, q]));
  const successors = new Map(quests.map(q => [q.id, [] as typeof quests]));
  for (const q of quests) {
    for (const dep of q.deps) successors.get(dep)?.push(q);
  }
  const indexed = indexCampaignEvents(quests);
  const campaign = {
    id: campaignSpec.id ?? "main",
    progressMode: campaignSpec.progressMode ?? "solo",
    quests,
    questsById,
    successors,
    ...indexed,
  };

  const store = loadRuntime<{
    createProgressSnapshot: (...args: unknown[]) => unknown;
    conditionState: (...args: unknown[]) => { count: number; done: boolean };
    markCondition: (...args: unknown[]) => void;
    rollRepeatable: (...args: unknown[]) => void;
    transact: (...args: unknown[]) => unknown;
    unlocked: (...args: unknown[]) => boolean;
    recordFor: (...args: unknown[]) => { complete: boolean; conditions: Record<string, { count: number; done: boolean }>; rewards: Record<string, boolean> };
    scopeFor: (...args: unknown[]) => string | undefined;
  }>("progress/store.js", [
    "createProgressSnapshot", "conditionState", "markCondition", "rollRepeatable",
    "transact", "unlocked", "recordFor", "scopeFor",
  ], { world });

  const autoClaim = vi.fn();
  const createProgressSnapshotSpy = vi.fn((...args: unknown[]) => store.createProgressSnapshot(...args));

  const conditionsMod = loadRuntime<{
    creditEvent: (...args: unknown[]) => void;
    creditKill: (...args: unknown[]) => void;
    inspect: (...args: unknown[]) => void;
  }>("conditions/index.js", ["creditEvent", "creditKill", "inspect"], {
    createProgressSnapshot: createProgressSnapshotSpy,
    conditionState: store.conditionState,
    markCondition: store.markCondition,
    rollRepeatable: store.rollRepeatable,
    transact: store.transact,
    unlocked: store.unlocked,
    autoClaim,
  });

  const listeners: Record<string, (...args: any[]) => void> = {};
  const signal = (name: string) => ({
    subscribe(cb: (...args: any[]) => void) {
      const prev = listeners[name];
      listeners[name] = prev ? (...args) => { prev(...args); cb(...args); } : cb;
    },
  });
  const pendingRuns: Array<() => void> = [];
  const system = {
    currentTick: 10,
    beforeEvents: { startup: signal("startup") },
    run: (fn: () => void) => { pendingRuns.push(fn); },
  };
  const flushTick = () => {
    system.currentTick += 1;
    while (pendingRuns.length) pendingRuns.shift()!();
  };

  function makePlayer(id: string) {
    const props = new Map<string, string>();
    return {
      id, isValid: true, typeId: "minecraft:player",
      getDynamicProperty: vi.fn((key: string) => props.get(key)),
      setDynamicProperty: vi.fn((key: string, value?: string) => {
        if (value === undefined) props.delete(key);
        else props.set(key, value);
      }),
    };
  }
  const player = makePlayer("player-1");
  const partner = makePlayer("partner");
  const teamMap = new Map<string, string>();
  const scopeFor = (p: typeof player, camp: typeof campaign) => {
    if (camp.progressMode === "team") {
      const teamId = teamMap.get(p.id);
      return teamId ? { owner: world, id: teamId, revision: 1, parts: ["team", camp.id, teamId] } : undefined;
    }
    return { owner: p, id: p.id, parts: ["solo", camp.id] };
  };

  loadRuntime("main.js", [], {
    ItemStack,
    buildId: "test",
    grantStarterBook: false,
    campaigns: new Map([[campaign.id, campaign]]),
    creditEvent: conditionsMod.creditEvent,
    creditKill: conditionsMod.creditKill,
    inspect: conditionsMod.inspect,
    scopeFor,
    editTeam: vi.fn(),
    invalidateQuestBook: vi.fn(),
    trackQuestBooks: vi.fn(),
    ui: (k: string) => k,
    system,
    world: {
      getAllPlayers: () => [player, partner],
      beforeEvents: { playerInteractWithEntity: signal("beforeInteract") },
      afterEvents: Object.fromEntries([
        ...(campaignSpec.modern ? ["entityTamed"] : []), "dataDrivenEntityTrigger",
        "entitySpawn", "playerSpawn", "playerLeave", "entityDie", "playerDimensionChange",
        "playerBreakBlock", "playerPlaceBlock", "playerInteractWithEntity", "playerInteractWithBlock",
        "itemStartUse", "itemUse", "itemCompleteUse", "itemStopUse", "itemReleaseUse",
      ].map(name => [name, signal(name)])),
    },
  }, source => tameScript(source, true, quests.some(q => q.conditions.some(c => c.type === "breed"))));

  return {
    campaign, player, partner, listeners, system, flushTick, store, autoClaim,
    getDynamicProperty: campaign.progressMode === "team" ? getDynamicProperty : player.getDynamicProperty,
    createProgressSnapshotSpy, teamMap,
    record: (questId: string, teamId?: string, owner = player) => {
      const scope = teamId
        ? { owner: world, id: teamId, revision: 1, parts: ["team", campaign.id, teamId] }
        : { owner, id: owner.id, parts: ["solo", campaign.id] };
      return store.recordFor(scope, campaign.questsById.get(questId)!);
    },
  };
}

describe("event conditions runtime", () => {
  it("credits break_block, place_block, interact_entity (excluding quest_book_view), and clamps at target count", () => {
    const h = createRuntimeHarness({
      quests: [
        { id: "q_break", conditions: [{ id: "c1", type: "break_block", blockId: "minecraft:oak_log", count: 2 }] },
        { id: "q_place", conditions: [{ id: "c1", type: "place_block", blockId: "minecraft:stone", count: 1 }] },
        { id: "q_inter", conditions: [{ id: "c1", type: "interact_entity", entityId: "minecraft:villager_v2", count: 2 }] },
        { id: "q_book", conditions: [{ id: "c1", type: "interact_entity", entityId: "tzgq:quest_book_view", count: 1 }] },
      ],
    });

    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:oak_log" } } });
    expect(h.record("q_break").conditions.c1).toEqual({ count: 1, done: false });
    expect(h.record("q_break").complete).toBe(false);

    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:oak_log" } } });
    expect(h.record("q_break").conditions.c1).toEqual({ count: 2, done: true });
    expect(h.record("q_break").complete).toBe(true);
    expect(h.autoClaim).toHaveBeenCalledTimes(1);

    // Extra breaks do not exceed target count.
    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:oak_log" } } });
    expect(h.record("q_break").conditions.c1.count).toBe(2);

    h.listeners.playerPlaceBlock({ player: h.player, block: { typeId: "minecraft:stone" } });
    expect(h.record("q_place").complete).toBe(true);

    h.listeners.playerInteractWithEntity({ player: h.player, target: { typeId: "minecraft:villager_v2" } });
    expect(h.record("q_inter").conditions.c1).toEqual({ count: 1, done: false });
    h.listeners.playerInteractWithEntity({ player: h.player, target: { typeId: "minecraft:villager_v2" } });
    expect(h.record("q_inter").complete).toBe(true);

    // Quest book view entity is excluded from interact_entity.
    h.listeners.playerInteractWithEntity({ player: h.player, target: { typeId: "tzgq:quest_book_view" } });
    expect(h.record("q_book").complete).toBe(false);
  });

  it("distinguishes instant itemUse from continuous itemStartUse + itemCompleteUse without double-counting", () => {
    const h = createRuntimeHarness({
      quests: [
        { id: "q_pearl", conditions: [{ id: "c1", type: "use_item", itemId: "minecraft:ender_pearl", count: 2 }] },
        { id: "q_apple", conditions: [{ id: "c1", type: "use_item", itemId: "minecraft:apple", count: 2 }] },
      ],
    });

    // Instant use: itemUse without itemStartUse credits once after 1 tick.
    h.listeners.itemUse({ source: h.player, itemStack: { typeId: "minecraft:ender_pearl" } });
    expect(h.record("q_pearl").conditions.c1).toBeUndefined();
    h.flushTick();
    expect(h.record("q_pearl").conditions.c1).toEqual({ count: 1, done: false });

    // Continuous use (itemStartUse before itemUse in same tick): canceled via itemStopUse -> 0 credit.
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    h.listeners.itemUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    h.flushTick();
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    expect(h.record("q_apple").conditions.c1).toBeUndefined();

    // Continuous use (itemUse before itemStartUse in same tick): completed via itemCompleteUse -> exactly 1 credit.
    h.listeners.itemUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    h.flushTick();
    expect(h.record("q_apple").conditions.c1).toBeUndefined();
    h.listeners.itemCompleteUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    expect(h.record("q_apple").conditions.c1).toEqual({ count: 1, done: false });

    // Continuous use released early via itemReleaseUse -> 0 credit.
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    h.listeners.itemUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    h.flushTick();
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:apple" } });
    expect(h.record("q_apple").conditions.c1).toEqual({ count: 1, done: false });
  });

  it("credits kill by family, handles missing type_family safely, and shares one snapshot with entityId kill", () => {
    const h = createRuntimeHarness({
      quests: [
        { id: "q_zombie", conditions: [{ id: "c1", type: "kill", entityId: "minecraft:zombie", count: 2 }] },
        { id: "q_undead", conditions: [{ id: "c1", type: "kill", family: "undead", count: 2 }] },
      ],
    });

    const zombie = {
      typeId: "minecraft:zombie",
      getComponent: (id: string) => id === "minecraft:type_family" ? { hasTypeFamily: (f: string) => f === "undead" || f === "monster" } : undefined,
    };
    const creeper = {
      typeId: "minecraft:creeper",
      getComponent: (id: string) => id === "minecraft:type_family" ? { hasTypeFamily: (f: string) => f === "monster" } : undefined,
    };
    const brokenEntity = {
      typeId: "minecraft:armor_stand",
      getComponent: () => { throw new Error("unavailable"); },
    };

    h.createProgressSnapshotSpy.mockClear();
    h.listeners.entityDie({ deadEntity: zombie, damageSource: { damagingEntity: h.player } });
    expect(h.record("q_zombie").conditions.c1).toEqual({ count: 1, done: false });
    expect(h.record("q_undead").conditions.c1).toEqual({ count: 1, done: false });
    // Single snapshot shared between direct entityId and family checks.
    expect(h.createProgressSnapshotSpy).toHaveBeenCalledTimes(1);

    h.listeners.entityDie({ deadEntity: creeper, damageSource: { damagingEntity: h.player } });
    expect(h.record("q_undead").conditions.c1).toEqual({ count: 1, done: false });

    expect(() => h.listeners.entityDie({ deadEntity: brokenEntity, damageSource: { damagingEntity: h.player } })).not.toThrow();
    expect(h.record("q_undead").conditions.c1).toEqual({ count: 1, done: false });
  });

  it("does not credit locked quests until their prerequisite completes", () => {
    const h = createRuntimeHarness({
      quests: [
        { id: "q1", conditions: [{ id: "c1", type: "place_block", blockId: "minecraft:stone", count: 1 }] },
        { id: "q2", dependencies: ["q1"], lockedProgress: "afterUnlock", conditions: [{ id: "c1", type: "break_block", blockId: "minecraft:oak_log", count: 1 }] },
      ],
    });

    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:oak_log" } } });
    expect(h.record("q2").conditions.c1).toBeUndefined();

    h.listeners.playerPlaceBlock({ player: h.player, block: { typeId: "minecraft:stone" } });
    expect(h.record("q1").complete).toBe(true);

    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:oak_log" } } });
    expect(h.record("q2").complete).toBe(true);
  });

  it("credits team progress and stops crediting old team after leaving", () => {
    const h = createRuntimeHarness({
      progressMode: "team",
      quests: [
        { id: "q1", conditions: [{ id: "c1", type: "break_block", blockId: "minecraft:oak_log", count: 3 }] },
      ],
    });

    h.teamMap.set(h.player.id, "t:alpha");
    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:oak_log" } } });
    expect(h.record("q1", "t:alpha").conditions.c1).toEqual({ count: 1, done: false });

    // Player leaves team alpha.
    h.teamMap.delete(h.player.id);
    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:oak_log" } } });
    expect(h.record("q1", "t:alpha").conditions.c1).toEqual({ count: 1, done: false });
  });

  it("avoids DP reads on unmatched events and only reads indexed quests on matched events", () => {
    const h = createRuntimeHarness({
      quests: [
        { id: "q_match", conditions: [{ id: "c1", type: "break_block", blockId: "minecraft:oak_log", count: 2 }] },
        { id: "q_other_1", conditions: [{ id: "c1", type: "break_block", blockId: "minecraft:stone", count: 2 }] },
        { id: "q_other_2", conditions: [{ id: "c1", type: "place_block", blockId: "minecraft:dirt", count: 2 }] },
      ],
    });

    h.getDynamicProperty.mockClear();
    h.createProgressSnapshotSpy.mockClear();

    // Unmatched block: zero DP reads, zero snapshots.
    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:sand" } } });
    expect(h.createProgressSnapshotSpy).not.toHaveBeenCalled();
    expect(h.getDynamicProperty).not.toHaveBeenCalled();

    // Matched block: 1 snapshot and only reads q_match, not q_other_1 or q_other_2.
    h.listeners.playerBreakBlock({ player: h.player, brokenBlockPermutation: { type: { id: "minecraft:oak_log" } } });
    expect(h.createProgressSnapshotSpy).toHaveBeenCalledTimes(1);
    const readKeys = h.getDynamicProperty.mock.calls.map(call => String(call[0]));
    expect(readKeys.some(k => k.includes("q_match"))).toBe(true);
    expect(readKeys.some(k => k.includes("q_other_1") || k.includes("q_other_2"))).toBe(false);
  });

  it("credits bow and trident on release after charging, ignores stop, and deduplicates release + stop", () => {
    const h = createRuntimeHarness({
      quests: [
        { id: "q_bow", conditions: [{ id: "c1", type: "use_item", itemId: "minecraft:bow", count: 5 }] },
        { id: "q_trident", conditions: [{ id: "c1", type: "use_item", itemId: "minecraft:trident", count: 5 }] },
      ],
    });

    // Bow: start -> release credits 1.
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.flushTick();
    expect(h.record("q_bow").conditions.c1).toBeUndefined();
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 1, done: false });

    // Bow: start -> stop credits 0.
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 1, done: false });

    // Bow: start -> release -> stop credits only 1 (total 2).
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 2, done: false });

    // Bow: itemUse -> release (without itemStartUse) also credits 1 (total 3).
    h.listeners.itemUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.flushTick();
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 2, done: false });
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 3, done: false });

    // Bow: stray release without charging credits 0.
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 3, done: false });

    // Trident: start -> release credits 1; start -> stop credits 0; start -> release -> stop credits 1 (total 2).
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:trident" } });
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:trident" } });
    expect(h.record("q_trident").conditions.c1).toEqual({ count: 1, done: false });

    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:trident" } });
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:trident" } });
    expect(h.record("q_trident").conditions.c1).toEqual({ count: 1, done: false });

    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:trident" } });
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:trident" } });
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:trident" } });
    expect(h.record("q_trident").conditions.c1).toEqual({ count: 2, done: false });
  });

  it("ignores crossbow loading (itemCompleteUse) and credits only firing (instant itemUse)", () => {
    const h = createRuntimeHarness({
      quests: [
        { id: "q_xbow", conditions: [{ id: "c1", type: "use_item", itemId: "minecraft:crossbow", count: 3 }] },
      ],
    });

    // Loading a crossbow: start + use -> complete must NOT credit.
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:crossbow" } });
    h.listeners.itemUse({ source: h.player, itemStack: { typeId: "minecraft:crossbow" } });
    h.flushTick();
    h.listeners.itemCompleteUse({ source: h.player, itemStack: { typeId: "minecraft:crossbow" } });
    expect(h.record("q_xbow").conditions.c1).toBeUndefined();

    // Firing a loaded crossbow: instant itemUse without itemStartUse credits 1.
    h.listeners.itemUse({ source: h.player, itemStack: { typeId: "minecraft:crossbow" } });
    h.flushTick();
    expect(h.record("q_xbow").conditions.c1).toEqual({ count: 1, done: false });

    // Aborted load: start -> release does NOT credit.
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:crossbow" } });
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:crossbow" } });
    expect(h.record("q_xbow").conditions.c1).toEqual({ count: 1, done: false });
  });

  it("handles stop-before-release within 1 tick and ignores stale stops after 5 ticks", () => {
    const h = createRuntimeHarness({
      quests: [
        { id: "q_bow", conditions: [{ id: "c1", type: "use_item", itemId: "minecraft:bow", count: 5 }] },
      ],
    });

    // start -> stop -> release (same tick): credits 1, and duplicate release does not re-credit.
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 1, done: false });

    // start -> stop -> release (+1 tick): credits 1 (total 2).
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.system.currentTick += 1;
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 2, done: false });

    // start -> stop -> release (5 ticks later): stale, credits 0 (stays 2).
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.system.currentTick += 5;
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 2, done: false });

    // start -> release -> stop: credits 1 (total 3).
    h.listeners.itemStartUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemReleaseUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    h.listeners.itemStopUse({ source: h.player, itemStack: { typeId: "minecraft:bow" } });
    expect(h.record("q_bow").conditions.c1).toEqual({ count: 3, done: false });
  });
});

it("checks hand before break, interaction before consumption, and main hand at death", () => {
  const blockId = "minecraft:stone";
  const tool = { typeId: "minecraft:iron_pickaxe", hasTag: vi.fn((id: string) => id === "minecraft:is_pickaxe") };
  const use = (id: string, held: object) => ({ id, conditions: [{ id: "c", type: "break_block", blockId, count: 2, when: { held } }] });
  const h = createRuntimeHarness({ quests: [
    use("pick", { itemIds: [tool.typeId] }), use("empty", { empty: true }),
    use("either", { itemTag: "minecraft:is_pickaxe", empty: true }),
    { id: "wolf", conditions: [{ id: "c", type: "interact_entity", entityId: "minecraft:wolf", count: 1,
      when: { held: { itemIds: ["minecraft:name_tag"] } } }] },
    { id: "kill", conditions: [{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1,
      when: { held: { itemIds: [tool.typeId] } } }] },
  ] });
  const mine = (itemStackBeforeBreak?: unknown) => h.listeners.playerBreakBlock({
    player: h.player, brokenBlockPermutation: { type: { id: blockId } }, itemStackBeforeBreak,
  });
  mine({ typeId: "minecraft:stick" });
  mine(tool);
  mine();
  expect(tool.hasTag).toHaveBeenCalledWith("minecraft:is_pickaxe");
  expect(h.record("pick").conditions.c.count).toBe(1);
  expect(h.record("empty").conditions.c.count).toBe(1);
  expect(h.record("either").complete).toBe(true);
  h.listeners.playerInteractWithEntity({ player: h.player, target: { typeId: "minecraft:wolf" },
    beforeItemStack: { typeId: "minecraft:name_tag" } });
  expect(h.record("wolf").complete).toBe(true);
  const getEquipment = vi.fn().mockReturnValueOnce(undefined).mockReturnValue(tool);
  Object.assign(h.player, { getComponent: (id: string) => id === "minecraft:equippable" && { getEquipment } });
  const kill = () => h.listeners.entityDie({ deadEntity: { typeId: "minecraft:zombie" }, damageSource: { damagingEntity: h.player } });
  kill();
  expect(h.record("kill").complete).toBe(false);
  kill();
  expect(getEquipment).toHaveBeenCalledWith("Mainhand");
  expect(h.record("kill").complete).toBe(true);
});

it("keeps ordinary use separate from first sneaking block interactions with any hammer", () => {
  const ids = ["iron", "wooden"].map(name => "utilitycraft:" + name + "_hammer");
  const use = { id: "c", type: "use_item", itemId: ids[0], ids, count: 3 };
  const blockIds = ["minecraft:dirt", "minecraft:grass_block"];
  const h = createRuntimeHarness({ quests: [
    { id: "air", conditions: [use] },
    { id: "dig", conditions: [{ ...use, when: { onBlock: { blockIds, sneaking: true } } }] },
  ] });
  const player = Object.assign(h.player, { isSneaking: false });
  const click = (typeId: string, isFirstEvent = true, item = ids[0]) => h.listeners.playerInteractWithBlock({
    player, block: { typeId }, beforeItemStack: { typeId: item }, isFirstEvent,
  });
  click(blockIds[0]);
  player.isSneaking = true;
  click(blockIds[0], false);
  click("minecraft:stone");
  click(blockIds[0], true, "minecraft:stick");
  h.listeners.itemUse({ source: player, itemStack: { typeId: ids[0] } });
  h.flushTick();
  expect(h.record("dig").conditions.c?.count ?? 0).toBe(0);
  click(blockIds[0]);
  click(blockIds[1], true, ids[1]);
  expect(h.record("dig").conditions.c.count).toBe(2);
  expect(h.record("air").conditions.c.count).toBe(1);
});

// Optional BUG-Test release fixture. Import real definitions, never execute the add-on's scripts.
it.runIf(process.env.UTILITYCRAFT_ADDON)("credits each UtilityCraft hammer on both blocks only when sneaking (mock Bedrock events)", async () => {
  const { readFileSync } = await import("node:fs");
  const { readMainPackCatalog } = await import("../../src/editor/mainPack");
  const { canonicalize } = await import("../../src/export/configJs");
  const { toolWarnings } = await import("../../src/schema/useOnBlock");
  const resources = await readMainPackCatalog([readFileSync(process.env.UTILITYCRAFT_ADDON!)]);
  const ids = Object.keys(resources).filter(id => /^utilitycraft:\w+_hammer$/.test(id)).sort();
  expect(ids).toHaveLength(8);
  const blockIds = ["minecraft:dirt", "minecraft:grass_block"];
  const base = { id: "dig", type: "use_item" as const, count: 1, itemId: ids[0], itemIds: ids.slice(1) };
  const parsed = configSchema.parse(makeConfig([{ ...base, when: { onBlock: { blockIds, sneaking: true } } }]));
  const condition = (canonicalize(parsed).campaigns[0].quests[0] as { conditions: Record<string, unknown>[] }).conditions[0];
  for (const typeId of ids) {
    expect(toolWarnings({ ...base, itemId: typeId, itemIds: undefined }, resources)).toEqual(["ui.tool.noUse"]);
    for (const blockId of blockIds) {
      const h = createRuntimeHarness({ quests: [{ id: "hammer", conditions: [condition] }] });
      const player = Object.assign(h.player, { isSneaking: false });
      const click = () => h.listeners.playerInteractWithBlock({ player, block: { typeId: blockId },
        beforeItemStack: { typeId }, isFirstEvent: true });
      click();
      expect(h.record("hammer").complete).toBe(false);
      player.isSneaking = true;
      click();
      expect(h.record("hammer").complete).toBe(true);
    }
  }
}, 30000);

describe("tame", () => {
  const condition = { id: "c", type: "tame", count: 300 };
  const animal = { id: "wolf", typeId: "minecraft:wolf" };
  it("allows any, family or up to eight targets with held items", () => {
    const ids = Array.from({ length: 8 }, (_, i) => "test:a" + i);
    const accepts = (fields: object) => configSchema.safeParse(makeConfig([{ ...condition, ...fields }])).success;
    expect(accepts({})).toBe(true);
    expect(accepts({ family: "wolf", when: { held: { itemIds: ["minecraft:bone"] } } })).toBe(true);
    expect(accepts({ entityId: animal.typeId, entityIds: ids.slice(1) })).toBe(true);
    expect(accepts({ entityId: animal.typeId, entityIds: ids })).toBe(false);
    expect(accepts({ family: "wolf", entityId: animal.typeId })).toBe(false);
  });
  it("uses only entityTamed on modern clients, filters targets and held items and retains 256 IDs", () => {
    const h = createRuntimeHarness({ modern: true, quests: [{ id: "q", conditions: [
      condition, { ...condition, id: "alt", entityId: "minecraft:cat", ids: ["minecraft:cat", animal.typeId] },
      { ...condition, id: "family", family: "wolf" }, { ...condition, id: "skip", family: "cat" },
      { ...condition, id: "held", when: { held: { itemIds: ["minecraft:bone"] } } },
    ] }] });
    expect(h.listeners.dataDrivenEntityTrigger).toBeUndefined();
    expect(h.listeners.beforeInteract).toBeUndefined();
    const entity = { ...animal, getComponent: () => ({ hasTypeFamily: (f: string) => f === "wolf" }) };
    h.listeners.entityTamed({ entity, tamingEntity: entity });
    expect(h.record("q").conditions.c).toBeUndefined();
    const fire = (id: string) => h.listeners.entityTamed({ entity: { ...entity, id }, tamingEntity: h.player });
    fire("1");
    Object.assign(h.player, { getComponent: () => ({ getEquipment: () => ({ typeId: "minecraft:bone" }) }) });
    fire("1");
    fire("2");
    expect(h.record("q").conditions).toMatchObject({ c: { count: 2 }, alt: { count: 2 }, family: { count: 2 }, held: { count: 2 } });
    expect(h.record("q").conditions.skip).toBeUndefined();
    for (let i = 3; i <= 257; i++) fire(String(i));
    expect(h.record("q").conditions.c).toMatchObject({ count: 257, tamed: Array.from({length: 256}, (_, i) => String(i+2)) });
  });
  it("uses mount, rider, is_tamed then same-tick before interaction, never spawn or ownerless events", () => {
    const h = createRuntimeHarness({ quests: [{ id: "q", conditions: [condition] }] });
    const other = { ...h.player, getDynamicProperty: () => undefined, setDynamicProperty: vi.fn() };
    const trigger = (id: string, parts: Record<string, unknown> = {}, eventId = "minecraft:on_tame") =>
      h.listeners.dataDrivenEntityTrigger({ eventId, entity: { ...animal, id, getComponent: (k: string) => parts[k] } });
    const interact = (id: string, player: unknown = h.player) => h.listeners.beforeInteract({ player, target: { id } });
    trigger("trader");
    interact("stale");
    h.flushTick();
    trigger("stale");
    interact("feed");
    trigger("feed", {}, "minecraft:spawn_tame_adult");
    expect(h.record("q").conditions.c).toBeUndefined();
    trigger("feed");
    trigger("feed");
    const mount = (p: unknown) => ({ tamedToPlayer: p });
    const riders = (p: unknown) => ({ getRiders: () => [animal, p] });
    trigger("a", { "minecraft:tamemount": mount(h.player), "minecraft:rideable": riders(other) });
    trigger("b", { "minecraft:rideable": riders(h.player), "minecraft:is_tamed": mount(other) });
    interact("c", other);
    trigger("c", { "minecraft:is_tamed": mount(h.player) });
    expect(h.record("q").conditions.c).toMatchObject({ count: 4, tamed: ["feed","a","b","c"] });
    expect(other.setDynamicProperty).not.toHaveBeenCalled();
  });
});

describe("breed", () => {
  const condition = { id: "c", type: "breed", count: 10 };
  it("accepts any, family or eight distinct animals and warns about villagers", () => {
    const ids = Array.from({ length: 8 }, (_, i) => "test:a" + i);
    const accepts = (fields: object) => configSchema.safeParse(makeConfig([{ ...condition, ...fields }])).success;
    expect(accepts({})).toBe(true);
    expect(accepts({ family: "cow" })).toBe(true);
    expect(accepts({ family: "cow", entityId: ids[0] })).toBe(false);
    expect(accepts({ entityId: ids[0], entityIds: ids.slice(1) })).toBe(true);
    expect(accepts({ entityId: "minecraft:cow", entityIds: ids })).toBe(false);
    const config = configSchema.parse(makeConfig([{ ...condition, entityId: "minecraft:villager_v2" }]));
    expect(validate(config, { lang: { en_US: {}, zh_CN: {} }, skin: prototypeSkin() }))
      .toContainEqual(expect.objectContaining({ code: "breed.villager", severity: "warning" }));
  });

  function setup() {
    const h = createRuntimeHarness({ quests: [{ id: "q", conditions: [
      condition, { ...condition, id: "held", when: { held: { itemIds: ["minecraft:wheat"] } } },
      { ...condition, id: "family", family: "cow" }, { ...condition, id: "other", family: "wolf" },
    ] }] });
    const animal = (species: string, id: string, x = 0) => ({
      id, typeId: "minecraft:" + species, dimension: { id: "overworld" }, location: { x, y: 64, z: 0 },
      hasComponent: () => id === "baby", getComponent: () => ({ hasTypeFamily: (family: string) => family === species }),
    });
    const feed = (species = "cow", id = "a", player = h.player, item = "wheat") =>
      h.listeners.beforeInteract({ player, target: animal(species, id), itemStack: { typeId: "minecraft:" + item } });
    const born = (species = "cow", age = 50, x = 0, cause = "Born") => {
      h.system.currentTick += age;
      h.listeners.entitySpawn({ cause, entity: animal(species, "child", x) });
    };
    return { ...h, feed, born, animal, count: () => h.record("q").conditions.c?.count ?? 0 };
  }

  it.each([[0,0,0],[9,0,0],[10,16,1],[300,0,1],[301,0,0],[50,16.1,0]])("age %i, distance %f", (ticks,x,expected) => {
    const h = setup();
    h.feed();
    h.born("cow", ticks, x);
    expect(h.count()).toBe(expected);
  });
  it("consumes distinct parents once and uses the feeding item", () => {
    const h = setup();
    h.feed();
    h.feed();
    h.feed("cow", "b");
    h.born();
    h.born();
    expect(h.count()).toBe(1);
    expect(h.record("q").conditions.held.count).toBe(1);
    expect(h.record("q").conditions.family.count).toBe(1);
    expect(h.record("q").conditions.other).toBeUndefined();
  });
  it("credits each player once for a mule and ignores unrelated births", () => {
    const h = setup();
    h.feed("horse");
    h.feed("donkey", "b", h.partner);
    h.born("sheep");
    expect(h.count()).toBe(0);
    h.born("mule");
    expect(h.count()).toBe(1);
    expect(h.record("q", undefined, h.partner).conditions.c.count).toBe(1);
  });
  it("ignores eggs, babies, villagers, missing records and Event", () => {
    const h = setup();
    h.born();
    h.feed("cow", "a", h.player, "cow_spawn_egg");
    h.feed("cow", "baby");
    h.born("cow", 0);
    h.born();
    h.feed("villager_v2");
    h.born("villager_v2");
    h.feed();
    h.born("cow", 50, 0, "Event");
    expect(h.count()).toBe(0);
  });
  it.each(["turtle","frog"])("counts pregnancy for %s", species => {
    const h = setup();
    h.feed(species);
    h.born(species);
    expect(h.count()).toBe(0);
    h.listeners.dataDrivenEntityTrigger({ entity: h.animal(species, "a"), eventId: "minecraft:become_pregnant" });
    expect(h.count()).toBe(1);
  });
});
