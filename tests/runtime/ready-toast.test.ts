import { describe, expect, it, vi } from "vitest";
import { loadRuntime, mockContainer } from "./chest-harness";

class Stack {
  maxAmount = 64;
  constructor(public typeId: string, public amount = 1) {}
  clone() { return new Stack(this.typeId, this.amount); }
  hasTag() { return false; }
}

function setup(questConditions: unknown[]) {
  const properties = new Map<string, string>();
  const world = {
    getDynamicProperty: (name: string) => properties.get(name),
    setDynamicProperty: (name: string, value: string) => properties.set(name, value),
  };
  const store = loadRuntime<Record<string, any>>("progress/store.js", [
    "createProgressSnapshot", "transact", "unlocked", "rollRepeatable", "markCondition", "conditionState",
  ], { world });
  const quest = { id: "q1", chapterId: "ch1", pageId: "p1", titleKey: "t.q1", deps: [], depMode: "all", conditions: questConditions, rewards: [] };
  const config = loadRuntime<{ indexCampaignEvents: (quests: unknown[]) => Record<string, unknown> }>(
    "config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });
  const campaign: Record<string, any> = {
    id: "c1", progressMode: "solo", chapters: [{ id: "ch1", order: 1, pages: [{ id: "p1" }] }], quests: [quest],
    successors: new Map(), questsById: new Map([[quest.id, quest]]), ...config.indexCampaignEvents([quest]),
  };
  const toasts: string[] = [];
  const conditions = loadRuntime<Record<string, any>>("conditions/index.js", ["inspect", "inspectCollect", "submit", "readyToSubmit"], {
    world,
    createProgressSnapshot: store.createProgressSnapshot,
    conditionState: store.conditionState,
    markCondition: store.markCondition,
    rollRepeatable: store.rollRepeatable,
    transact: store.transact,
    unlocked: store.unlocked,
    autoClaim: vi.fn(),
    enqueueQuestToast: (_player: unknown, _campaign: unknown, entry: { id: string }) => toasts.push(entry.id),
  });
  const container = mockContainer(4);
  const player = { id: "p1", isValid: true, typeId: "minecraft:player", getComponent: () => ({ container }) };
  const scope = { owner: player, id: "p1", parts: ["solo", campaign.id] };
  (player as any).getDynamicProperty = (name: string) => properties.get(name);
  (player as any).setDynamicProperty = (name: string, value: string) => properties.set(name, value);
  const snapshot = () => store.createProgressSnapshot(scope, campaign);
  return { conditions, campaign, scope, player, container, quest, toasts, snapshot };
}

const planks = { id: "c", type: "collect", itemId: "minecraft:oak_planks", ids: ["minecraft:oak_planks", "minecraft:spruce_planks"], count: 6, consume: true };

describe("ready-to-submit toast", () => {
  it("toasts once when the items are ready, again only after they were lost, and not on submit", () => {
    const h = setup([planks]);
    expect(h.campaign.hasSubmit).toBe(true);
    h.container.setItem(0, new Stack("minecraft:oak_planks", 3) as any);
    h.conditions.inspectCollect(h.player, h.campaign, h.scope, h.snapshot());
    expect(h.toasts).toEqual([]);

    h.container.setItem(1, new Stack("minecraft:spruce_planks", 3) as any);
    h.conditions.inspectCollect(h.player, h.campaign, h.scope, h.snapshot());
    h.conditions.inspectCollect(h.player, h.campaign, h.scope, h.snapshot());
    expect(h.toasts).toEqual(["q1"]);

    h.container.setItem(1, undefined);
    h.conditions.inspectCollect(h.player, h.campaign, h.scope, h.snapshot());
    h.container.setItem(1, new Stack("minecraft:spruce_planks", 3) as any);
    h.conditions.inspectCollect(h.player, h.campaign, h.scope, h.snapshot());
    expect(h.toasts).toEqual(["q1", "q1"]);

    const snap = h.snapshot();
    expect(h.conditions.submit(h.player, h.campaign, h.scope, h.quest, h.quest.conditions[0], snap)).toBe("success");
    expect(snap.record("q1").complete).toBe(true);
    expect(h.container.getItem(0)).toBeUndefined();
    expect(h.container.getItem(1)).toBeUndefined();
    expect(h.toasts).toEqual(["q1", "q1"]);
  });

  it("waits for a manual checkmark, which still toasts on completion", () => {
    const h = setup([planks, { id: "tick", type: "checkmark" }]);
    h.container.setItem(0, new Stack("minecraft:oak_planks", 6) as any);
    h.conditions.inspectCollect(h.player, h.campaign, h.scope, h.snapshot());
    expect(h.toasts).toEqual([]);
    const snap = h.snapshot();
    expect(h.conditions.submit(h.player, h.campaign, h.scope, h.quest, h.quest.conditions[0], snap)).toBe("success");
    expect(h.toasts).toEqual([]);
    expect(h.conditions.submit(h.player, h.campaign, h.scope, h.quest, h.quest.conditions[1], snap)).toBe("success");
    expect(h.toasts).toEqual(["q1"]);
  });

  it("still toasts on submit when no ready toast was shown first", () => {
    const h = setup([planks]);
    h.container.setItem(0, new Stack("minecraft:oak_planks", 6) as any);
    expect(h.conditions.submit(h.player, h.campaign, h.scope, h.quest, h.quest.conditions[0], h.snapshot())).toBe("success");
    expect(h.toasts).toEqual(["q1"]);
  });
});

describe("live collect progress in the detail", () => {
  const detail = loadRuntime<{ detailSlots: (...args: unknown[]) => ({ text: string } | undefined)[] }>("ui/chestDetail.js", ["detailSlots"], {});
  it("shows carried items for collect conditions that are not consumed", () => {
    const quest = { id: "q1", conditions: [{ id: "c", type: "collect", itemId: "minecraft:oak_log", count: 8 }], rewards: [] };
    const record = { complete: false, conditions: {}, rewards: {} };
    const slots = detail.detailSlots(quest, record, "active", undefined, () => 5);
    expect(slots[31]?.text).toBe("5/8");
    const done = detail.detailSlots(quest, { ...record, conditions: { c: { count: 8, done: true } } }, "active", undefined, () => 2);
    expect(done[31]?.text).toBe("8/8");
  });
});

describe("ready-to-submit node badge", () => {
  const slotsMod = loadRuntime<{ chestSlots: (...args: unknown[]) => { text?: string }[] }>("ui/chestSlots.js", ["chestSlots"], {});
  it("adds _ready to an active quest frame only", () => {
    const layout = { token: "c/ch/p1", actions: [{ kind: "quest", id: "a" }, { kind: "quest", id: "b" }, { kind: "quest", id: "c" }], edges: [] };
    const quests = new Map([["a", { id: "a", shape: "circle" }], ["b", { id: "b", shape: "square" }], ["c", { id: "c", shape: "circle" }]]);
    const states: Record<string, string> = { a: "active", b: "active", c: "claimable" };
    const slots = slotsMod.chestSlots(layout, quests, (quest: { id: string }) => states[quest.id], () => "locked",
      undefined, undefined, undefined, undefined, undefined, (quest: { id: string }) => quest.id !== "b");
    expect(slots.slice(1).map(slot => slot.text)).toEqual([
      "r|textures/tzgq/start_frame_circle_active_ready",
      "n|textures/tzgq/start_frame_square_active",
      "q|textures/tzgq/start_frame_circle_claimable",
    ]);
  });
});

describe("single-type collection", () => {
  const [oak, spruce] = planks.ids;
  const condition = { ...planks, count: 4, sameItem: true, itemTag: "minecraft:planks" };
  function inventory(items: [string, number][]) {
    const h = setup([condition]);
    items.forEach(([id, amount], slot) => {
      const stack = new Stack(id, amount);
      stack.hasTag = () => true;
      h.container.setItem(slot, stack as any);
    });
    return {
      submit: () => h.conditions.submit(h.player, h.campaign, h.scope, h.quest, h.quest.conditions[0], h.snapshot()),
      amounts: () => items.map((_, slot) => h.container.getItem(slot)?.amount ?? 0),
    };
  }

  it("does not mix types or consume partial stacks on failure", () => {
    const h = inventory([[oak, 2], [spruce, 2]]);
    expect(h.submit()).toBe("missing");
    expect(h.amounts()).toEqual([2, 2]);
  });

  it.each([
    { items: [[spruce, 4], [oak, 4]], left: [4, 0] },
    { items: [["mod:a", 5], [oak, 2], [spruce, 2], [spruce, 3]], left: [5, 2, 0, 1] },
    { items: [["mod:b", 2], ["mod:a", 4], ["mod:b", 2]], left: [0, 4, 0] },
  ])("picks primary, alternatives, then tags in first-slot order ($left)", ({ items, left }) => {
    const h = inventory(items as [string, number][]);
    expect(h.submit()).toBe("success");
    expect(h.amounts()).toEqual(left);
  });
});
