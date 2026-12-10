import { describe, expect, it } from "vitest";
import { loadRuntime, mockContainer } from "./chest-harness";
import { questConfigSchema } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { questDetailUi } from "../../src/export/detailUi";
import { unwrapModal, context, loadSampleConfig } from "../helpers";

function createStoreHost() {
  const properties = new Map<string, string>();
  const world = {
    getDynamicProperty: (name: string) => properties.get(name),
    setDynamicProperty: (name: string, value: string) => properties.set(name, value),
  };
  const store = loadRuntime<{
    createProgressSnapshot: (scope: any, campaign: any) => any;
    recordFor: (scope: any, quest: any) => any;
    transact: (scope: any, campaign: any, quest: any, op: any, snap?: any) => any;
    unlocked: (scope: any, campaign: any, quest: any, snap?: any) => boolean;
    chapterForScope: (scope: any, campaign: any, chapter: any, snap?: any) => boolean;
    stateFor: (scope: any, campaign: any, quest: any, rec?: any, snap?: any) => string;
    cooldownRemainingMs: (quest: any, rec: any, now?: number) => number;
    rollRepeatable: (scope: any, campaign: any, quest: any, snap?: any, now?: number) => boolean;
    markCondition: (rec: any, quest: any, cond: any, count: number) => void;
    conditionState: (rec: any, id: string) => any;
    key: (...parts: string[]) => string;
    write: (owner: any, name: string, value: any) => void;
  }>("progress/store.js", [
    "createProgressSnapshot", "recordFor", "transact", "unlocked", "chapterForScope",
    "stateFor", "cooldownRemainingMs", "rollRepeatable", "markCondition", "conditionState", "key", "write",
  ], { world });
  return { world, properties, store };
}

class MockItemStack {
  maxAmount = 64;
  constructor(public typeId: string, public amount = 1) {}
  isStackableWith(other: MockItemStack) { return this.typeId === other.typeId; }
  clone() { return new MockItemStack(this.typeId, this.amount); }
}

function makePlayer(id: string, slots = 4, initialItems: { slot: number; typeId: string; amount: number }[] = []) {
  const container = mockContainer(slots);
  for (const item of initialItems) container.setItem(item.slot, new MockItemStack(item.typeId, item.amount) as any);
  const messages: unknown[] = [];
  const spawned: { item: MockItemStack; loc: { x: number; y: number; z: number } }[] = [];
  let xp = 0;
  const props = new Map<string, string>();
  return {
    id,
    isValid: true,
    typeId: "minecraft:player",
    dimension: {
      id: "minecraft:overworld",
      getBiome: () => ({ id: "minecraft:plains" }),
      spawnItem: (item: MockItemStack, loc: { x: number; y: number; z: number }) => spawned.push({ item, loc }),
    },
    location: { x: 0, y: 64, z: 0 },
    container,
    messages,
    spawned,
    get xp() { return xp; },
    getComponent: () => ({ container }),
    addExperience: (amount: number) => { xp += amount; },
    addLevels: (amount: number) => { xp += amount * 100; },
    sendMessage: (msg: unknown) => messages.push(msg),
    getDynamicProperty: (name: string) => props.get(name),
    setDynamicProperty: (name: string, value: string) => props.set(name, value),
  };
}

function makeCampaign(progressMode: "solo" | "team" = "solo") {
  const q1 = {
    id: "q_repeat",
    chapterId: "ch1",
    pageId: "p1",
    titleKey: "tzgq.campaign.c1.q_repeat",
    deps: [] as string[],
    depMode: "all",
    repeatable: { cooldownSec: 60 },
    autoClaim: false,
    conditions: [{ id: "c1", type: "checkmark" }],
    rewards: [{ id: "r1", type: "item", itemId: "minecraft:diamond", count: 1 }],
  };
  const q2 = {
    id: "q_next",
    chapterId: "ch1",
    pageId: "p1",
    titleKey: "tzgq.campaign.c1.q_next",
    deps: ["q_repeat"],
    depMode: "all",
    conditions: [{ id: "c1", type: "checkmark" }],
    rewards: [],
  };
  const q3 = {
    id: "q_ch2",
    chapterId: "ch2",
    pageId: "p1",
    titleKey: "tzgq.campaign.c1.q_ch2",
    deps: [],
    depMode: "all",
    conditions: [{ id: "c1", type: "checkmark" }],
    rewards: [],
  };
  const chapters = [
    { id: "ch1", order: 1, pages: [{ id: "p1" }] },
    { id: "ch2", order: 2, requires: { previousChapter: true }, pages: [{ id: "p1" }] },
  ];
  const quests: any[] = [q1, q2, q3];
  const kills = new Map<string, any[]>();
  const successors = new Map<string, any[]>([["q_repeat", [q2]]]);
  return {
    id: "c1",
    progressMode,
    chapters,
    quests,
    questsById: new Map(quests.map(q => [q.id, q])),
    kills,
    successors,
  };
}

describe("repeatable quests, autoClaim, and detail tags", () => {
  it("validates cooldownSec bounds and warns on autoClaim without rewards", () => {
    const config = loadSampleConfig();
    const quest = config.campaigns[0].quests[0];
    quest.repeatable = { cooldownSec: 0 };
    expect(questConfigSchema.safeParse(config).success).toBe(false);
    const badIssues = validate(config, context());
    expect(badIssues.some(issue => issue.code === "repeatable.cooldown" && issue.severity === "error")).toBe(true);

    quest.repeatable = { cooldownSec: 31_536_001 };
    expect(questConfigSchema.safeParse(config).success).toBe(false);
    expect(validate(config, context()).some(issue => issue.code === "repeatable.cooldown")).toBe(true);

    quest.repeatable = { cooldownSec: 60 };
    quest.autoClaim = true;
    quest.rewards = [];
    expect(questConfigSchema.safeParse(config).success).toBe(true);
    const warnIssues = validate(config, context());
    expect(warnIssues.some(issue => issue.code === "autoclaim.empty" && issue.severity === "warning")).toBe(true);
  });

  it("resets repeatable quest only after cooldown, increments cycle, and keeps downstream & chapters unlocked", () => {
    const { store } = createStoreHost();
    const player = makePlayer("p1");
    const campaign = makeCampaign("solo");
    const scope = { owner: player, id: player.id, parts: ["solo", campaign.id] };
    const [q1, q2] = campaign.quests;
    const rewards = loadRuntime<{ claim: any; autoClaim: any }>("rewards/index.js", ["claim", "autoClaim"], {
      ItemStack: MockItemStack,
      inventory: (p: any) => p.container,
      transact: store.transact,
    });

    // Complete q1 and q2, claim q1 reward -> ch2 unlocks.
    const snap = store.createProgressSnapshot(scope, campaign);
    store.transact(scope, campaign, q1, (rec: any, save: any) => {
      store.markCondition(rec, q1, q1.conditions[0], 1);
      save();
    }, snap);
    store.transact(scope, campaign, q2, (rec: any, save: any) => {
      store.markCondition(rec, q2, q2.conditions[0], 1);
      save();
    }, snap);
    expect(rewards.claim(player, campaign, scope, q1, q1.rewards[0], snap)).toBe("success");
    const settled = snap.record(q1.id);
    expect(typeof settled.claimedAt).toBe("number");
    expect(store.stateFor(scope, campaign, q1, settled, snap)).toBe("complete");
    expect(store.chapterForScope(scope, campaign, campaign.chapters[1], snap)).toBe(true);

    // Before cooldown expires: no reset, and node slot uses _cooldown suffix.
    const chestSlotsMod = loadRuntime<{ chestSlots: any }>("ui/chestSlots.js", ["chestSlots"], {});
    const layout = { token: "TZGQ/v1/p1", actions: [{ kind: "quest", id: q1.id }], edges: [] };
    const beforeSnap = store.createProgressSnapshot(scope, campaign);
    expect(store.cooldownRemainingMs(q1, beforeSnap.record(q1.id), settled.claimedAt + 30_000)).toBe(30_000);
    expect(store.rollRepeatable(scope, campaign, q1, beforeSnap, settled.claimedAt + 59_999)).toBe(false);
    expect(beforeSnap.record(q1.id).complete).toBe(true);
    expect(beforeSnap.record(q1.id).cycle ?? 0).toBe(0);
    const cooldownSlots = chestSlotsMod.chestSlots(
      layout, campaign.questsById,
      (q: any) => store.stateFor(scope, campaign, q, undefined, beforeSnap),
      () => "locked", () => ({}), () => true, () => "visible",
      (id: string) => beforeSnap.complete(id),
      (q: any) => store.cooldownRemainingMs(q, beforeSnap.record(q.id), settled.claimedAt + 30_000) > 0,
    );
    expect(cooldownSlots[1].text).toBe("textures/tzgq/start_frame_normal_complete_cooldown");

    // After cooldown expires: resets cleanly with cycle = 1, downstream & chapter 2 stay unlocked, slot returns to normal path.
    const afterSnap = store.createProgressSnapshot(scope, campaign);
    expect(store.rollRepeatable(scope, campaign, q1, afterSnap, settled.claimedAt + 60_000)).toBe(true);
    const reset = afterSnap.record(q1.id);
    expect(reset.complete).toBe(false);
    expect(reset.conditions).toEqual({});
    expect(reset.rewards).toEqual({});
    expect(reset.claimedAt).toBeUndefined();
    expect(reset.cycle).toBe(1);
    expect(afterSnap.complete(q1.id)).toBe(true);
    expect(store.unlocked(scope, campaign, q2, afterSnap)).toBe(true);
    expect(store.chapterForScope(scope, campaign, campaign.chapters[1], afterSnap)).toBe(true);
    expect(store.stateFor(scope, campaign, q1, reset, afterSnap)).toBe("active");
    const resumedSlots = chestSlotsMod.chestSlots(
      layout, campaign.questsById,
      (q: any) => store.stateFor(scope, campaign, q, undefined, afterSnap),
      () => "locked", () => ({}), () => true, () => "visible",
      (id: string) => afterSnap.complete(id),
      (q: any) => store.cooldownRemainingMs(q, afterSnap.record(q.id), settled.claimedAt + 60_000) > 0,
    );
    expect(resumedSlots[1].text).toBe("textures/tzgq/start_frame_normal_active");
  });

  it("does not reset when a pending intent exists and rejects stale cross-cycle confirmations", () => {
    const { store } = createStoreHost();
    const player = makePlayer("p1");
    const campaign = makeCampaign("solo");
    const scope = { owner: player, id: player.id, parts: ["solo", campaign.id] };
    const [q1] = campaign.quests;
    const now = 1_700_000_000_000;
    store.write(scope.owner, store.key(...scope.parts, q1.id), {
      version: 1,
      revision: 3,
      complete: true,
      claimedAt: now - 120_000,
      conditions: { c1: { count: 1, done: true, intent: { state: "pending", player: "p1", at: now - 120_000 } } },
      rewards: { r1: { state: "claimed", player: "p1", at: now - 120_000 } },
    });
    const snap = store.createProgressSnapshot(scope, campaign);
    expect(store.rollRepeatable(scope, campaign, q1, snap, now)).toBe(false);
    expect(snap.record(q1.id).complete).toBe(true);

    // Stale cross-cycle confirmation must be rejected by detailAction.
    const detail = loadRuntime<{ detailAction: any; detailSlots: any }>("ui/chestDetail.js", ["detailAction", "detailSlots"], {});
    const { pending } = detail.detailAction({ kind: "claim", entry: q1.rewards[0] }, undefined, 5, 0);
    expect(pending.cycle).toBe(0);
    expect(detail.detailAction({ kind: "confirm" }, pending, 5, 1).execute).toBeUndefined();
    expect(detail.detailAction({ kind: "confirm" }, pending, 5, 0).execute).toEqual(pending);
  });

  it("shares cycle and cooldown across a team and prevents double claims in the same tick", () => {
    const { world, store } = createStoreHost();
    const p1 = makePlayer("p1");
    const p2 = makePlayer("p2");
    const campaign = makeCampaign("team");
    const scope = { owner: world, id: "team_1", revision: 1, parts: ["team", campaign.id, "team_1"] };
    const [q1] = campaign.quests;
    const rewards = loadRuntime<{ claim: any }>("rewards/index.js", ["claim"], {
      ItemStack: MockItemStack,
      inventory: (p: any) => p.container,
      transact: store.transact,
    });
    const snap1 = store.createProgressSnapshot(scope, campaign);
    const snap2 = store.createProgressSnapshot(scope, campaign);
    store.transact(scope, campaign, q1, (rec: any, save: any) => {
      store.markCondition(rec, q1, q1.conditions[0], 1);
      save();
    }, snap1);

    // Both teammates try to claim in the same tick: only the first succeeds.
    expect(rewards.claim(p1, campaign, scope, q1, q1.rewards[0], snap1)).toBe("success");
    expect(rewards.claim(p2, campaign, scope, q1, q1.rewards[0], snap2)).toBe("claimed");
    expect(p1.container.getItem(0)?.typeId).toBe("minecraft:diamond");
    expect(p2.container.getItem(0)).toBeUndefined();

    // Shared cooldown applies to p2 as well.
    const claimedAt = snap2.record(q1.id).claimedAt;
    expect(store.cooldownRemainingMs(q1, snap2.record(q1.id), claimedAt + 10_000)).toBe(50_000);
  });

  it("auto-claims on completion, drops overflowing items at feet, and grants only to triggerer in team mode", () => {
    const { world, store } = createStoreHost();
    const campaign = makeCampaign("team");
    const scope = { owner: world, id: "team_1", revision: 1, parts: ["team", campaign.id, "team_1"] };
    const [q1] = campaign.quests;
    q1.autoClaim = true;
    q1.rewards = [
      { id: "r1", type: "item", itemId: "minecraft:diamond", count: 1 },
      { id: "r2", type: "item", itemId: "minecraft:emerald", count: 1 },
    ];
    const rewards = loadRuntime<{ claim: any; autoClaim: any }>("rewards/index.js", ["claim", "autoClaim"], {
      ItemStack: MockItemStack,
      inventory: (p: any) => p.container,
      transact: store.transact,
    });
    const conditions = loadRuntime<{ submit: any }>("conditions/index.js", ["submit"], {
      createProgressSnapshot: store.createProgressSnapshot,
      conditionState: store.conditionState,
      markCondition: store.markCondition,
      rollRepeatable: store.rollRepeatable,
      transact: store.transact,
      unlocked: store.unlocked,
      autoClaim: rewards.autoClaim,
    });

    // Player 1 has only 1 inventory slot: r1 fits in inventory, r2 overflows and spawns at p1's feet.
    const p1 = makePlayer("p1", 1);
    const p2 = makePlayer("p2", 4);
    const snap = store.createProgressSnapshot(scope, campaign);
    expect(conditions.submit(p1, campaign, scope, q1, q1.conditions[0], snap)).toBe("success");
    expect(p1.container.getItem(0)?.typeId).toBe("minecraft:diamond");
    expect(p1.spawned).toHaveLength(1);
    expect(p1.spawned[0].item.typeId).toBe("minecraft:emerald");
    expect(p1.spawned[0].item.amount).toBe(1);
    expect(p1.spawned[0].loc).toEqual({ x: 0, y: 64.5, z: 0 });
    expect(p1.messages).toContainEqual({ translate: "tzgq.ui.overflow_dropped", with: ["1"] });
    expect(p1.messages).toContainEqual({ translate: "tzgq.ui.auto_claimed", with: { rawtext: [{ translate: q1.titleKey }] } });
    expect(snap.record(q1.id).rewards.r1?.state).toBe("claimed");
    expect(snap.record(q1.id).rewards.r2?.state).toBe("claimed");
    expect(typeof snap.record(q1.id).claimedAt).toBe("number");
    expect(p2.container.getItem(0)).toBeUndefined();
    expect(p2.spawned).toHaveLength(0);
  });

  it("initializes claimedAt on first rollRepeatable for legacy completed records missing cycle and claimedAt", () => {
    const { store } = createStoreHost();
    const player = makePlayer("p1");
    const campaign = makeCampaign("solo");
    const scope = { owner: player, id: player.id, parts: ["solo", campaign.id] };
    const [q1] = campaign.quests;
    // Legacy v1 record: complete + all rewards claimed, no cycle, no claimedAt.
    store.write(scope.owner, store.key(...scope.parts, q1.id), {
      version: 1,
      revision: 2,
      complete: true,
      conditions: { c1: { count: 1, done: true } },
      rewards: { r1: { state: "claimed", player: "p1", at: 1000 } },
    });
    const t0 = 2_000_000_000_000;
    const snap1 = store.createProgressSnapshot(scope, campaign);
    expect(store.rollRepeatable(scope, campaign, q1, snap1, t0)).toBe(false);
    expect(snap1.record(q1.id).claimedAt).toBe(t0);
    expect(snap1.record(q1.id).complete).toBe(true);

    // After cooldownSec from t0, it resets into cycle 1.
    const snap2 = store.createProgressSnapshot(scope, campaign);
    expect(store.rollRepeatable(scope, campaign, q1, snap2, t0 + 60_000)).toBe(true);
    expect(snap2.record(q1.id).cycle).toBe(1);
    expect(snap2.record(q1.id).complete).toBe(false);
  });

  it("exports static optional/repeatable tags and cooldown display in detailUi without ' or '", () => {
    const config = loadSampleConfig();
    const quest = config.campaigns[0].quests[0];
    quest.optional = true;
    quest.repeatable = { cooldownSec: 300 };
    const ui = questDetailUi(quest, "test-0", 10, context().lang, undefined, "btb");
    const serialized = JSON.stringify(ui);
    expect(serialized).not.toContain(" or ");
    const bodyControls = Object.assign({}, ...unwrapModal(ui).controls![1].body.controls!);
    expect(bodyControls.tag_optional.bindings).toBeUndefined();
    expect(bodyControls.tag_repeatable.bindings).toBeUndefined();
    expect(bodyControls.state_cooldown).toBeUndefined();
    expect(bodyControls.state_cooldown_time.controls[0].text.text).toBe("#hover_text");
    expect(bodyControls.state_cooldown_time.controls[0].text.collection_index).toBe(12);
    expect(bodyControls.state_cooldown_time.controls[0].text.bindings[0].binding_condition).toBe("always");
    expect(bodyControls.state_cooldown_icon).toBeDefined();
    expect(bodyControls.state_cooldown_tip).toBeUndefined();
    expect(bodyControls.state_cooldown_time.offset[1] + bodyControls.state_cooldown_time.size[1] / 2)
      .toBe(bodyControls.state_cooldown_icon.offset[1] + bodyControls.state_cooldown_icon.size[1] / 2);
  });

  it("writes updated pure cooldown countdown text into container slot detailStart+2 across consecutive updateDetail calls", () => {
    const { world, store } = createStoreHost();
    const player = makePlayer("p1");
    const campaign = makeCampaign("solo");
    const scope = { owner: player, id: player.id, parts: ["solo", campaign.id] };
    const [q1] = campaign.quests;
    const baseNow = 1_700_000_000_000;
    store.write(scope.owner, store.key(...scope.parts, q1.id), {
      version: 1,
      revision: 2,
      complete: true,
      claimedAt: baseNow,
      conditions: { c1: { count: 1, done: true } },
      rewards: { r1: { state: "claimed", player: "p1", at: baseNow } },
    });
    const detailMod = loadRuntime<{ detailSlots: any; detailPageTag: any }>("ui/chestDetail.js", ["detailSlots", "detailPageTag"], {});
    let currentTick = 0;
    const chest = loadRuntime<{ updateDetail: any }>("ui/chest.js", ["updateDetail"], {
      ItemStack: MockItemStack,
      world,
      system: { get currentTick() { return currentTick; } },
      campaigns: new Map([[campaign.id, campaign]]),
      chestTitle: "Quests",
      bookModals: [],
      layouts: {},
      modalStart: 400,
      inspect: () => {},
      submit: () => "success",
      claim: () => "success",
      detailAction: () => ({}),
      detailPageTag: detailMod.detailPageTag,
      detailSlots: detailMod.detailSlots,
      resetDetail: () => {},
      protectChestTitle: () => {},
      chestSlots: () => [],
      dependencyState: () => "locked",
      ui: (id: string) => id,
      key: store.key,
      read: () => ({}),
      write: () => {},
      scopeFor: () => scope,
      stateFor: store.stateFor,
      createProgressSnapshot: store.createProgressSnapshot,
      cooldownRemainingMs: store.cooldownRemainingMs,
      rollAllRepeatables: () => false,
      rollRepeatable: store.rollRepeatable,
    });
    const container = mockContainer(60);
    const view = {
      player, campaign, scope, container,
      slots: [{ text: "page:p1" }],
      detail: { id: "d0", quest: q1, start: 10 },
    };

    const origNow = Date.now;
    try {
      Date.now = () => baseNow + 10_000;
      chest.updateDetail(view, store.createProgressSnapshot(scope, campaign));
      const firstText = container.getItem(12)?.nameTag;
      expect(firstText).toBe("50s");

      currentTick = 20;
      Date.now = () => baseNow + 15_000;
      chest.updateDetail(view, store.createProgressSnapshot(scope, campaign));
      const secondText = container.getItem(12)?.nameTag;
      expect(secondText).toBe("45s");
      expect(secondText).not.toBe(firstText);
    } finally {
      Date.now = origNow;
    }
  });
});
