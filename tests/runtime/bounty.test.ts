import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";
import type { Bounty, BountyBoard } from "../../src/schema/quest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as mirror from "../../src/editor/bountyBoard";
import { advanceBountyPreview } from "../../src/editor/bountyPreview";

function offer(id: string, patch: Partial<Bounty> = {}) {
  const conditions = [{ id: "kill", type: "kill", entityId: "minecraft:zombie", count: 1 }] as Bounty["conditions"];
  const rewards = [{ id: "xp", type: "xp", amount: 1, unit: "levels" }] as Bounty["rewards"];
  const quest = { id, chapterId: "bounty", pageId: "bounty", deps: [], conditions, rewards };
  return { ...quest, quest, titleKey: id, descriptionKey: id, icon: "book", detailId: `bty_${id}`, toastId: `b000${["first", "second", "third"].indexOf(id) + 1}`, weight: 1, reputation: 3, ...patch };
}

const first = offer("first", { timeLimitMinutes: 1, noDeath: true, failReputation: 2 });
const second = offer("second", { abandonReputation: 1 });
const third = offer("third");
const board = {
  id: "bounty", titleKey: "bounty", icon: "book", slots: 3, maxActive: 2, refreshMinutes: 20, cooldownMinutes: 1,
  failedCooldownMinutes: 1, abandonCooldownMinutes: 1,
  reputation: { objective: "tzgq_rep", unlocks: [{ at: 10, rerollDiscount: 25 }] },
  reroll: { cost: { type: "item", itemId: "minecraft:emerald", count: 3 } },
  pools: [{ id: "base", weight: 1, bounties: [first, second, third] }],
} satisfies BountyBoard;

type Slot = { state: string; bountyId?: string; instance: number; readyAt?: number; record?: {
  revision: number; complete: boolean; conditions: Record<string, unknown>; rewards: Record<string, { state: string }>;
} };
type BoardState = { lock?: number; completed?: number; nextRefresh: number; serial: number; slots: Slot[] };
type Ctx = { campaign: { quests: typeof first["quest"][]; kills: Map<string, unknown[]> }; scope: unknown };
const pure = loadRuntime<{
  newBoard: (now: number) => BoardState;
  drawOffer: (pools: BountyBoard["pools"], used: Set<string>, qualifies: (pool: BountyBoard["pools"][number]) => boolean, rng: () => number) => Bounty | undefined;
  refreshBoard: (state: BoardState, board: BountyBoard, now: number, perks: { slots: number }, offers: Map<string, Bounty>,
    qualifies: () => boolean, fail: () => void, rng: () => number) => void;
  fillOffers: (state: BoardState, board: BountyBoard, slots: number[], qualifies: () => boolean, rng: () => number) => void;
  discountedCost: (cost: NonNullable<BountyBoard["reroll"]>["cost"], discount: number) => number;
}>("bounty/board.js", ["rerollSlots", "BOUNTY_PROPERTY", "newBoard", "boardBenefits", "cooldown", "acceptOffer", "discountedCost", "fillOffers", "drawOffer", "refreshBoard", "rescheduleRefresh"], {});

it("weights both levels, filters eligibility, and leaves unfillable slots empty after one overdue refresh", () => {
  const pools = [{ id: "blocked", weight: 100, bounties: [third] },
    { id: "ordinary", weight: 1, bounties: [first] },
    { id: "favored", weight: 3, bounties: [second, { ...third, weight: 2 }] }];
  const eligible = (pool: { id: string }) => pool.id !== "blocked";
  expect(pure.drawOffer(pools, new Set(), eligible, () => 0.2)?.id).toBe(first.id);
  expect(pure.drawOffer(pools, new Set(), eligible, () => 0.3)?.id).toBe(second.id);
  expect(pure.drawOffer(pools, new Set(), eligible, () => 0.9)?.id).toBe(third.id);
  expect(pure.drawOffer(pools, new Set([first.id, second.id, third.id]), eligible, () => 0)).toBeUndefined();

  const state = pure.newBoard(0);
  const rng = vi.fn(() => 0);
  const onePool = { ...board, pools: [{ id: "one", weight: 1, bounties: [first] }] };
  pure.refreshBoard(state, onePool, 100000, { slots: 3 }, new Map([[first.id, first]]), () => true, vi.fn(), rng);
  expect(state.slots.map(slot => slot.state)).toEqual(["offered", "empty", "empty"]);
  expect(state.nextRefresh).toBe(120000);
  expect(state.serial).toBe(1);
  pure.refreshBoard(state, onePool, 100001, { slots: 3 }, new Map([[first.id, first]]), () => true, vi.fn(), rng);
  expect(rng).toHaveBeenCalledTimes(2);
  expect(pure.discountedCost(board.reroll.cost, 25)).toBe(3);
});

function game(definition: BountyBoard | BountyBoard[] = board) {
  let tick = 0;
  const system = { currentTick: 0 };
  const properties = () => {
    const data = new Map<string, string>();
    return { getDynamicProperty: (id: string) => data.get(id), setDynamicProperty: (id: string, value: string) => data.set(id, value) };
  };
  const player = { ...properties(), typeId: "minecraft:player", id: "player", isValid: true, sendMessage: vi.fn() };
  const bag = mockContainer(10);
  const scores = new Map<string, number>();
  const objective = (name: string) => ({
    getScore: (target: typeof player) => scores.get(name + target.id), setScore: (target: typeof player, value: number) => scores.set(name + target.id, value),
  });
  const reputation = objective("tzgq_rep");
  const score = Object.assign(reputation, { of: objective });
  let leave: (event: { playerId: string }) => void;
  const world = { ...properties(), getAbsoluteTime: () => tick,
    afterEvents: { playerLeave: { subscribe(callback: typeof leave) { leave = callback; } } },
    scoreboard: { getObjective: (name: string) => name === "north_rep" ? objective(name) : score, addObjective: objective } };
  const config = loadRuntime<Record<string, unknown>>("config/index.js", ["campaigns", "indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });
  const indexEvents = vi.fn(config.indexCampaignEvents as (...args: unknown[]) => unknown);
  const progress = loadRuntime<Record<string, unknown>>("progress/store.js", [
    "createProgressSnapshot", "scopeFor", "transact", "recordFor", "conditionState", "markCondition", "rollRepeatable", "unlocked",
  ], { world });
  const conditions = loadRuntime<{ completeCondition: (...args: unknown[]) => void }>("conditions/index.js", ["completeCondition"],
    { world, ...progress, autoClaim: vi.fn() });
  const notice = vi.fn(() => true);
  const runtime = loadRuntime<{
    now: () => number;
    bountyBoards: (id?: string) => BountyBoard[];
    readBountyBoard: (player: unknown, def?: BountyBoard) => { state: BoardState; reputation: number; benefits: { slots: number; discount: number } };
    toggleBountyLock: (player: unknown, index: number, instance: number) => boolean;
    acceptBounty: (player: unknown, index: number, instance: number, def?: BountyBoard) => boolean;
    abandonBounty: (player: unknown, index: number, instance: number, def?: BountyBoard) => boolean;
    finishBounty: (player: unknown, index: number, instance: number, def?: BountyBoard) => boolean;
    bountyRerollStatus: (player: unknown, board: object, only?: number) => { amount: number; affordable: boolean; canReroll: boolean };
    rerollBounties: (player: unknown, only?: number, def?: BountyBoard) => boolean;
    bountyDeath: (player: unknown) => void;
    bountyTimerSettings: (player: unknown, key?: string, minutes?: number, def?: BountyBoard) => { refresh: number; failed: number; abandon: number } | undefined;
    activeBountyCampaign: (player: unknown, includeReady?: boolean) => Ctx | undefined;
  }>("bounty/index.js", ["readBountyBoard", "toggleBountyLock", "acceptBounty", "abandonBounty", "finishBounty", "bountyRerollStatus", "rerollBounties", "bountyDeath", "bountyTimerSettings", "bountyBoards", "activeBountyCampaign", "now"],
    { ...pure, system, world, bountyDefinitions: Array.isArray(definition) ? definition : [definition], ...config, indexCampaignEvents: indexEvents, ...progress, inventory: () => bag, notify: notice, BTB_SLOT_ICON_LEN: 64 });
  return { leave: () => leave({ playerId: player.id }), runtime, indexEvents, player, properties, bag, score, notice, progress, conditions, time: (at: number) => { system.currentTick += Math.max(0, at - tick); tick = at; },
    /** Ticks pass while the world's own time stands still or jumps. */
    frozen: (ticks: number, jump = 0) => { system.currentTick += ticks; tick += jump; }, world };
}

it("draws a bounty with its own prerequisite only once that quest is complete", () => {
  const gated = { ...second, requires: { questId: "intro" } };
  const pools = [{ id: "open", weight: 1, bounties: [gated] }];
  const done = new Set<string>();
  const eligible = (entry: { requires?: { questId?: string } }) => !entry.requires?.questId || done.has(entry.requires.questId);
  for (const rules of [pure, mirror]) {
    done.clear();
    expect(rules.drawOffer(pools, new Set(), eligible, () => 0)).toBeUndefined();
    done.add("intro");
    expect(rules.drawOffer(pools, new Set(), eligible, () => 0)?.id).toBe(second.id);
  }
  // A lock does not keep an offer the player can no longer draw.
  const state = pure.newBoard(0);
  const locked = { ...board, pools: [{ id: "mixed", weight: 1, bounties: [gated, first] }] };
  const offers = new Map<string, Bounty>([[gated.id, gated], [first.id, first]]);
  const refresh = (now: number) => pure.refreshBoard(state, locked, now, { slots: 1 }, offers, eligible as () => boolean, vi.fn(), () => 0);
  refresh(0);
  expect(state.slots[0].bountyId).toBe(gated.id);
  state.lock = state.slots[0].instance;
  done.clear();
  refresh(1);
  expect(state.lock).toBeUndefined();
  expect(state.slots[0].bountyId).toBe(first.id);
});

it("keeps the editor board mirror identical to the packaged rules after erasing types", () => {
  const js = readFileSync(new URL("../../public/template/Quests_BP/scripts/bounty/board.js", import.meta.url), "utf8");
  const typed = readFileSync(new URL("../../src/editor/bountyBoard.ts", import.meta.url), "utf8");
  const emit = (source: string) => ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: true },
  }).outputText.replace(/\(([a-zA-Z_$][\w$]*)\) =>/g, "$1 =>");
  expect(emit(typed)).toBe(emit(js));

  const pools = [{ id: "first", weight: 0, bounties: [{ ...first, weight: 0 }] },
    { id: "last", weight: 0, bounties: [{ ...second, weight: 0 }, { ...third, weight: 0 }] }];
  for (const roll of [0, 0.5, 0.99]) {
    expect(mirror.drawOffer(pools, new Set(), () => true, () => roll)?.id)
      .toBe(pure.drawOffer(pools, new Set(), () => true, () => roll)?.id);
    expect(mirror.drawOffer(pools, new Set(), () => true, () => roll)?.id).toBe(third.id);
  }
});

it("matches runtime state after each preview action and clock advance", () => {
  const definition: BountyBoard = {
    ...board, maxActive: 1, refreshMinutes: 0.2, cooldownMinutes: 0.2,
    reroll: { cost: { type: "item", itemId: "minecraft:emerald", count: 7 } },
    reputation: { objective: "tzgq_rep", unlocks: [{ at: 5, slots: 7, rerollDiscount: 33 }, { at: 5, rerollDiscount: 15 }] },
    pools: [
      { id: "open", weight: 0, bounties: [{ ...first, weight: 0, timeLimitMinutes: 0.1 }, { ...second, weight: 0 }, { ...third, weight: 0, reputation: 8 }] },
      { id: "locked", weight: 0, requires: { reputation: 5 }, bounties: [{ ...offer("fourth"), weight: 0 }] },
    ],
  };
  const { runtime, player, bag, time } = game(definition);
  const rolls = [0, 0.4, 0.91, 0.23];
  let index = 0;
  const random = () => rolls[index++ % rolls.length];
  const spy = vi.spyOn(Math, "random").mockImplementation(random);
  let preview: ReturnType<typeof advanceBountyPreview> | undefined;
  type Operation = Parameters<typeof advanceBountyPreview>[4];
  function step(tick: number, action?: Operation, inGame?: () => unknown) {
    time(tick);
    index = 0;
    inGame?.();
    const actual = runtime.readBountyBoard(player);
    index = 0;
    preview = advanceBountyPreview(preview, definition, tick, () => false, action, random);
    expect(preview, `tick ${tick}, ${action?.kind ?? "read"}`).toEqual({ state: actual.state, reputation: actual.reputation });
    expect(mirror.boardBenefits(definition, preview.reputation)).toEqual(actual.benefits);
    return actual;
  }
  try {
    const initial = step(0).state.slots;
    const timed = initial.findIndex(slot => slot.bountyId === first.id);
    const abandoned = initial.findIndex(slot => slot.bountyId === second.id);
    const claimed = initial.findIndex(slot => slot.bountyId === third.id);
    const slotAction = (kind: "accept" | "ready" | "remove", index: number) => ({ kind, index, instance: initial[index].instance } as const);
    const accept = (tick: number, index: number, expected = true) => step(tick, slotAction("accept", index), () => {
      expect(runtime.acceptBounty(player, index, initial[index].instance)).toBe(expected);
    });
    const abandon = (tick: number, index: number) => step(tick, slotAction("remove", index), () => {
      expect(runtime.abandonBounty(player, index, initial[index].instance)).toBe(true);
    });
    const timer = (tick: number, key: "refresh" | "failed" | "abandon", minutes: number) =>
      step(tick, { kind: "timer", key, minutes }, () => runtime.bountyTimerSettings(player, key, minutes));

    accept(1, timed);
    accept(2, abandoned, false);
    expect(step(121)).toMatchObject({ reputation: -2 });
    expect(preview!.state.slots[timed].state).toBe("failed");
    timer(122, "failed", 0.05);
    expect(abandon(123, timed).state.slots[timed].readyAt).toBe(183);
    accept(125, abandoned);
    timer(126, "abandon", 0.2);
    expect(abandon(127, abandoned).state.slots[abandoned].readyAt).toBe(367);
    accept(130, claimed);

    const id = `bounty:bounty:${initial[claimed].instance}`;
    const scope = () => runtime.activeBountyCampaign(player, true)!.scope as {
      bountyRecord: (id: string) => NonNullable<Slot["record"]>;
      saveBountyRecord: (id: string, record: NonNullable<Slot["record"]>) => void;
    };
    step(131, slotAction("ready", claimed), () => {
      const active = scope();
      active.saveBountyRecord(id, { ...active.bountyRecord(id), complete: true });
    });
    const unlocked = step(132, slotAction("remove", claimed), () => {
      const ready = scope();
      ready.saveBountyRecord(id, { ...ready.bountyRecord(id), rewards: { xp: { state: "claimed" } } });
      expect(runtime.finishBounty(player, claimed, initial[claimed].instance)).toBe(true);
    });
    expect(unlocked).toMatchObject({ reputation: 5, benefits: { slots: 8, discount: 33 } });
    expect(unlocked.state.slots[claimed].readyAt).toBe(372);
    expect(unlocked.state.slots.some(slot => slot.bountyId === "fourth")).toBe(true);

    expect(timer(140, "refresh", 0.25).state.nextRefresh).toBe(440);
    expect(step(500).state.nextRefresh).toBe(740);
    expect(step(1250).state.nextRefresh).toBe(1340);
    bag.setItem(0, new ItemStack("minecraft:emerald", 4));
    step(1251, { kind: "refresh", balance: 4 }, () => expect(runtime.rerollBounties(player)).toBe(false));
    expect(bag.getItem(0)?.amount).toBe(4);
    bag.setItem(0, new ItemStack("minecraft:emerald", 7));
    step(1251, { kind: "refresh", balance: 7 }, () => expect(runtime.rerollBounties(player)).toBe(true));
    expect(bag.getItem(0)?.amount).toBe(2);
    expect(mirror.discountedCost(definition.reroll!.cost, unlocked.benefits.discount)).toBe(5);
    accept(1252, timed, false);
  } finally {
    spy.mockRestore();
  }
});

it("persists personal timer overrides and applies each timer to its own transition", () => {
  const { runtime, player, properties, time } = game({
    ...board, refreshMinutes: 5, failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
    slots: 4,
  });
  const other = { ...player, ...properties(), id: "other" };
  expect(runtime.bountyTimerSettings(player)).toEqual({ refresh: 5, failed: 3, abandon: 8 });
  expect(runtime.readBountyBoard(player).state.nextRefresh).toBe(6000);
  expect(runtime.bountyTimerSettings(player, "refresh", 0)).toBeUndefined();
  const initial = runtime.readBountyBoard(player).state.slots;
  const failed = initial.findIndex(slot => slot.bountyId === "first");
  const abandoned = initial.findIndex(slot => slot.bountyId === "second");
  expect(runtime.acceptBounty(player, failed, initial[failed].instance)).toBe(true);
  expect(runtime.acceptBounty(player, abandoned, initial[abandoned].instance)).toBe(true);
  runtime.bountyDeath(player);
  time(100);
  expect(runtime.abandonBounty(player, failed, initial[failed].instance)).toBe(true);
  expect(runtime.bountyTimerSettings(player, "refresh", 10)?.refresh).toBe(10);
  expect(runtime.bountyTimerSettings(player, "failed", 0)?.failed).toBe(0);
  expect(runtime.bountyTimerSettings(player, "abandon", 2.5)?.abandon).toBe(2.5);
  expect(runtime.abandonBounty(player, abandoned, initial[abandoned].instance)).toBe(true);
  expect(runtime.readBountyBoard(player).state).toMatchObject({ nextRefresh: 12100 });
  const slots = runtime.readBountyBoard(player).state.slots;
  expect(slots[failed].readyAt).toBe(3700);
  expect(slots[abandoned].readyAt).toBe(3100);
  expect(slots[3].readyAt).toBe(12100);
  expect(runtime.bountyTimerSettings(player)).toEqual({ refresh: 10, failed: 0, abandon: 2.5 });
  expect(runtime.bountyTimerSettings(other)).toEqual({ refresh: 5, failed: 3, abandon: 8 });
});

it("keeps each player's active record isolated, preserves it through reroll, and adds claim reputation once", () => {
  const { runtime, player, bag, score, notice, progress, conditions } = game();
  const other = { ...player, id: "other", getDynamicProperty: () => undefined };
  const slots = runtime.readBountyBoard(player).state.slots;
  expect(new Set(slots.map(slot => slot.bountyId)).size).toBe(3);
  expect(runtime.acceptBounty(player, 0, slots[0].instance)).toBe(true);
  expect(runtime.acceptBounty(player, 1, slots[1].instance)).toBe(true);
  expect(runtime.acceptBounty(player, 2, slots[2].instance)).toBe(false);
  expect(runtime.activeBountyCampaign(other)).toBeUndefined();

  score.setScore(player, 10);
  bag.setItem(0, new ItemStack("minecraft:emerald", 2));
  expect(runtime.rerollBounties(player)).toBe(false);
  expect(bag.getItem(0)?.amount).toBe(2);
  bag.setItem(1, new ItemStack("minecraft:emerald", 2));
  expect(runtime.rerollBounties(player)).toBe(true);
  expect(bag.getItem(0)).toBeUndefined();
  expect(bag.getItem(1)?.amount).toBe(1);
  expect(runtime.readBountyBoard(player).state.slots.slice(0, 2).map(slot => slot.instance))
    .toEqual(slots.slice(0, 2).map(slot => slot.instance));

  const ctx = runtime.activeBountyCampaign(player)!;
  expect(ctx.campaign.kills.has("minecraft:zombie")).toBe(true);
  const quest = ctx.campaign.quests[0];
  conditions.completeCondition(player, ctx.campaign, ctx.scope, quest, quest.conditions[0]);
  expect(runtime.readBountyBoard(player).state.slots[0].state).toBe("ready");
  expect(notice).toHaveBeenCalledExactlyOnceWith(player, expect.objectContaining({ headingKey: "tzgq.ui.bounty_complete", toastId: expect.stringMatching(/^b000[1-3]$/) }));
  expect(runtime.finishBounty(player, 0, slots[0].instance)).toBe(false);
  const transact = progress.transact as (scope: unknown, campaign: unknown, quest: unknown,
    callback: (record: NonNullable<Slot["record"]>, save: () => void) => void) => void;
  transact(ctx.scope, ctx.campaign, quest, (record, save) => {
    record.rewards.xp = { state: "pending" };
    save();
  });
  expect(runtime.finishBounty(player, 0, slots[0].instance)).toBe(true);
  expect(runtime.finishBounty(player, 0, slots[0].instance)).toBe(false);
  expect(runtime.readBountyBoard(player).state.completed).toBe(1);
  expect(score.getScore(player)).toBe(13);
  expect(notice).toHaveBeenCalledTimes(1);
  expect(runtime.readBountyBoard(player).state.slots[0]).toMatchObject({ state: "empty", readyAt: 1200 });
});

it("expires and fails active offers once, applies abandonment, then draws a fresh instance after cooldown", () => {
  const { runtime, player, notice, score, time } = game();
  const initial = runtime.readBountyBoard(player).state.slots;
  const index = initial.findIndex(slot => slot.bountyId === first.id);
  const abandonIndex = initial.findIndex(slot => slot.bountyId === second.id);
  expect(runtime.acceptBounty(player, index, initial[index].instance)).toBe(true);
  expect(runtime.acceptBounty(player, abandonIndex, initial[abandonIndex].instance)).toBe(true);
  expect(runtime.abandonBounty(player, abandonIndex, initial[abandonIndex].instance)).toBe(true);
  runtime.bountyDeath(player);
  runtime.bountyDeath(player);
  expect(notice).toHaveBeenCalledExactlyOnceWith(player, expect.objectContaining({ headingKey: "tzgq.ui.bounty_failed", toastId: "f0001" }));
  expect(score.getScore(player)).toBe(-3);
  expect(runtime.readBountyBoard(player).state.slots[index]).toMatchObject({ state: "failed", instance: initial[index].instance });
  time(25000);
  expect(runtime.readBountyBoard(player).state.slots[index]).toMatchObject({ state: "failed", instance: initial[index].instance });
  expect(runtime.abandonBounty(player, index, initial[index].instance)).toBe(true);
  expect(runtime.readBountyBoard(player).state.slots[index]).toEqual({ state: "empty", readyAt: 26200 });
  expect(score.getScore(player)).toBe(-3);
  time(26200);
  const replacement = runtime.readBountyBoard(player).state.slots;
  const nextIndex = replacement.findIndex(slot => slot.bountyId === first.id);
  expect(replacement[nextIndex].instance).toBeGreaterThan(initial[index].instance);
  expect(runtime.acceptBounty(player, nextIndex, replacement[nextIndex].instance)).toBe(true);
  time(27400);
  expect(runtime.activeBountyCampaign(player)).toBeUndefined();
  expect(runtime.readBountyBoard(player).state.slots[nextIndex]).toMatchObject({ state: "failed", instance: replacement[nextIndex].instance });
  expect(notice).toHaveBeenCalledTimes(2);
  expect(score.getScore(player)).toBe(-5);
});

it("writes independent texture slots, timers, and the refresh state without deducting the cost", () => {
  const { runtime, player, bag } = game();
  const offered = runtime.readBountyBoard(player).state;
  const def = { ...board, page: "|bounty_board:0|", metadataStart: 85 };
  const entry = { ...first, wood: "mangrove", urgency: "red", iconTexture: "textures/items/book_normal" };
  const chest = loadRuntime<{ renderBountyBoard: (view: object, board: object) => void }>("ui/chest.js", ["renderBountyBoard"], {
    ItemStack, key: () => "", bountyDefinitions: [def], bountyQuestId: () => "", bountyRerollStatus: runtime.bountyRerollStatus,
    bountyOffer: (slot: Slot | undefined) => slot?.bountyId === first.id ? entry : undefined,
    formatCooldown: (ms: number) => String(ms),
  });
  const container = mockContainer(500);
  const view = { container, player, bounty: { def } };
  const renderedBoard = { state: offered, benefits: { slots: 3, discount: 25 }, reputation: 10, tick: 0, qualifies: () => true };
  chest.renderBountyBoard(view, renderedBoard);
  const index = offered.slots.findIndex(slot => slot.bountyId === first.id);
  expect(container.getItem(0)?.nameTag).toBe("|bounty_board:0|");
  expect(container.getItem(index + 1)).toMatchObject({ amount: 2, nameTag: "|bty:offered||wood:mangrove||urg:red|" });
  expect(container.getItem(index + 9)).toMatchObject({ amount: 1, nameTag: "textures/items/book_normal" });
  expect(container.getItem(index + 21)?.nameTag).toBe("textures/tzgq/bounty/hanging_sign_mangrove_no_chains");
  expect(container.getItem(28)?.nameTag).toBe("textures/tzgq/bounty/empty_no_chains");
  const blank = (index + 1) % 3;
  expect(container.getItem(1 + blank)?.nameTag).toBe("|barrier||slot_empty|");
  expect(container.getItem(85 + blank)?.nameTag).toBe("§r" + String(offered.nextRefresh * 50));
  expect(container.getItem(93 + index)?.nameTag).toBe("|offer:first|");
  expect(container.getItem(4)?.nameTag).toBe("|barrier||rep_locked|");
  expect(container.getItem(88)).toBeUndefined();
  expect(container.getItem(12)?.nameTag).toBe("textures/tzgq/start_concealed_hidden");
  expect(container.getItem(19)).toMatchObject({ amount: 1, nameTag: "|disabled|" });
  expect(container.getItem(30)?.nameTag).toBe("|need:3|");

  bag.setItem(0, new ItemStack("minecraft:emerald", 1));
  bag.setItem(7, new ItemStack("minecraft:emerald", 2));
  chest.renderBountyBoard(view, renderedBoard);
  expect(container.getItem(19)).toMatchObject({ amount: 2, nameTag: "|enabled|" });
  expect(container.getItem(30)?.nameTag).toBe("|price:3|");
  expect([bag.getItem(0)?.amount, bag.getItem(7)?.amount]).toEqual([1, 2]);
});

it("checks experience and scoreboard balances without paying until a reroll succeeds", () => {
  const xp = game({ ...board, reroll: { cost: { type: "xp", unit: "points", amount: 5 } } });
  let points = 4;
  const addExperience = vi.fn((delta: number) => { points += delta; });
  Object.assign(xp.player, { getTotalXp: () => points, addExperience });
  const xpBoard = xp.runtime.readBountyBoard(xp.player);
  expect(xp.runtime.bountyRerollStatus(xp.player, xpBoard)).toEqual({ amount: 5, affordable: false, canReroll: false });
  points = 5;
  expect(xp.runtime.bountyRerollStatus(xp.player, xpBoard).canReroll).toBe(true);
  expect(addExperience).not.toHaveBeenCalled();
  expect(xp.runtime.rerollBounties(xp.player)).toBe(true);
  expect(points).toBe(0);

  const score = game({ ...board, reroll: { cost: { type: "scoreboard", objective: "currency", amount: 5 } } });
  const scoreBoard = score.runtime.readBountyBoard(score.player);
  expect(score.runtime.bountyRerollStatus(score.player, scoreBoard).canReroll).toBe(false);
  score.score.setScore(score.player, 5);
  expect(score.runtime.bountyRerollStatus(score.player, scoreBoard).canReroll).toBe(true);
  expect(score.score.getScore(score.player)).toBe(5);
  expect(score.runtime.rerollBounties(score.player)).toBe(true);
  expect(score.score.getScore(score.player)).toBe(0);
});

it("provides a manual cancellation action in failed details and excludes it from active details", () => {
  const { detailSlots } = loadRuntime<{ detailSlots: (...args: unknown[]) =>
    ({ text?: string; action?: { kind: string } } | undefined)[] }>("ui/chestDetail.js", ["detailSlots"], {});
  const record = { complete: false, revision: 0, conditions: {}, rewards: {} };
  const draw = (state: string, remainingMs: number) => detailSlots({ conditions: [], rewards: [] }, record, "locked",
    undefined, undefined, 0, undefined, undefined, undefined, undefined, { state, remainingMs });
  const failed = draw("failed", 0);
  expect(failed[1]?.action?.kind).toBe("bounty_cancel_failed");
  expect(failed[4]?.text).toContain("|bty_status_failed|");
  expect(failed[2]).toBeUndefined();
  const active = draw("active", 13000);
  expect(active[1]?.action?.kind).toBe("bounty_abandon");
  expect(active[4]?.text).toContain("|bty_status_time|");
  expect(active[2]?.text).toBe("13s");
});

it("opens and closes a read-only lottery before accepting a bounty", () => {
  const activeBountyCampaign = vi.fn();
  const claim = vi.fn();
  const { handleBountyDetail } = loadRuntime<{ handleBountyDetail: (view: object, action: object, slot: object) => void }>(
    "ui/chest.js", ["handleBountyDetail"], {
      key: () => "", BOUNTY_CAMPAIGN: "$bounty", lotteryArt: { "$bounty/offer/draw": ["textures/items/apple"] },
      activeBountyCampaign, claim,
    });
  const reward = { id: "draw", type: "random", pool: [{ weight: 1, reward: { type: "item", itemId: "minecraft:apple" } }] };
  const detail = { index: 0, instance: 1, quest: { id: "offer", conditions: [], rewards: [reward] }, lottery: undefined };
  const view = { bounty: { detail } };
  const slot = { state: "offered", bountyId: "offer", instance: 1 };
  handleBountyDetail(view, { kind: "lottery_open", entry: reward, rewardIndex: 0 }, slot);
  expect(detail.lottery).toEqual({ rewardIndex: 0, position: 0, sub: 0, phase: "idle", art: ["textures/items/apple"] });
  handleBountyDetail(view, { kind: "lottery_spin", entry: reward, rewardIndex: 0 }, slot);
  expect(claim).not.toHaveBeenCalled();
  handleBountyDetail(view, { kind: "lottery_back" }, slot);
  expect(detail.lottery).toBeUndefined();
  expect(activeBountyCampaign).not.toHaveBeenCalled();
});

it("shares one property read per tick and one event index over 20 open detail ticks", () => {
  const collect = { id: "wood", type: "collect" as const, itemId: "minecraft:oak_log", count: 5 };
  const entry = { ...first, quest: { ...first.quest, conditions: [collect] }, conditions: [collect] };
  const definition = { ...board, slots: 1, pools: [{ ...board.pools[0], bounties: [entry] }] };
  const { runtime, player, time, indexEvents } = game(definition);
  const { instance } = runtime.readBountyBoard(player).state.slots[0];
  expect(runtime.acceptBounty(player, 0, instance)).toBe(true);
  const read = vi.spyOn(player, "getDynamicProperty");
  let wood = 1;
  const countInventory = vi.fn(() => new Map([[collect.itemId, wood]]));
  const detailSlots = vi.fn(() => []);
  const chest = loadRuntime<{
    views: Map<string, object>; pollBounty(view: object): void; markBountyInventory(player: object): void;
  }>("ui/chest.js", ["views", "pollBounty", "markBountyInventory"], {
    ...runtime, ItemStack, key: () => "", bountyDefinitions: [definition], bountyQuestId: () => "", bountyOffer: () => entry, countInventory, detailSlots,
  });
  const view = { player, container: mockContainer(100), bounty: { def: definition, detail: { index: 0, instance, slots: [], start: 32 } } };
  chest.views.set(player.id, view);
  for (let tick = 0; tick < 20; tick++) {
    time(tick);
    chest.pollBounty(view);
    const event = runtime.activeBountyCampaign(player);
    expect(event).toBeDefined();
    expect(runtime.activeBountyCampaign(player, true)).toBe(event);
  }
  expect(read.mock.calls.length).toBeLessThanOrEqual(20);
  expect(indexEvents).toHaveBeenCalledTimes(1);
  expect(countInventory).toHaveBeenCalledTimes(1);
  expect(detailSlots).toHaveBeenCalledTimes(1);
  time(20);
  chest.pollBounty(view);
  expect(detailSlots).toHaveBeenCalledTimes(2);
  chest.markBountyInventory(player);
  chest.pollBounty(view);
  expect(detailSlots).toHaveBeenCalledTimes(2);
  wood++;
  chest.markBountyInventory(player);
  chest.pollBounty(view);
  expect(countInventory).toHaveBeenCalledTimes(3);
  expect(detailSlots).toHaveBeenCalledTimes(3);
  const saved = JSON.parse(player.getDynamicProperty("tzgq:bounty")!);
  saved.slots[0].record.revision++;
  player.setDynamicProperty("tzgq:bounty", JSON.stringify(saved));
  time(21);
  chest.pollBounty(view);
  expect(detailSlots).toHaveBeenCalledTimes(4);
  expect(indexEvents).toHaveBeenCalledTimes(2);
  expect(runtime.abandonBounty(player, 0, instance)).toBe(true);
  expect(runtime.activeBountyCampaign(player)).toBeUndefined();
});

it.each(["item", "points", "levels", "scoreboard"] as const)("refunds %s when reroll persistence throws", unit => {
  const cost = unit === "item" ? board.reroll.cost : unit === "scoreboard"
    ? { type: unit, objective: "coins", amount: 3 } : { type: "xp" as const, unit, amount: 3 };
  const { runtime, player, score, bag } = game({ ...board, reroll: { cost } });
  const before = JSON.stringify(runtime.readBountyBoard(player).state);
  bag.setItem(0, new ItemStack("minecraft:emerald", 2));
  bag.setItem(1, new ItemStack("minecraft:emerald", 4));
  score.setScore(player, 6);
  let points = 6;
  Object.assign(player, { level: 6, getTotalXp: () => points,
    addExperience: (delta: number) => { points += delta; }, addLevels: (delta: number) => { points += delta; } });
  const write = vi.spyOn(player, "setDynamicProperty").mockImplementation(() => { throw Error("storage full"); });
  expect(runtime.rerollBounties(player)).toBe(false);
  expect(write).toHaveBeenCalledTimes(1);
  expect(player.getDynamicProperty("tzgq:bounty")).toBe(before);
  expect(JSON.stringify(runtime.readBountyBoard(player).state)).toBe(before);
  expect(points).toBe(6);
  expect(score.getScore(player)).toBe(6);
  expect([bag.getItem(0)?.amount, bag.getItem(1)?.amount]).toEqual([2, 4]);
});

it("does not save a reroll if the second inventory deduction fails", () => {
  const { runtime, player, bag } = game();
  const before = JSON.stringify(runtime.readBountyBoard(player).state);
  bag.setItem(0, new ItemStack("minecraft:emerald", 2));
  bag.setItem(1, new ItemStack("minecraft:emerald", 4));
  const set = bag.setItem;
  vi.spyOn(bag, "setItem").mockImplementationOnce(set).mockImplementationOnce(() => { throw Error("slot unavailable"); });
  const write = vi.spyOn(player, "setDynamicProperty");
  expect(runtime.rerollBounties(player)).toBe(false);
  expect(write).not.toHaveBeenCalled();
  expect(JSON.stringify(runtime.readBountyBoard(player).state)).toBe(before);
  expect([bag.getItem(0)?.amount, bag.getItem(1)?.amount]).toEqual([2, 4]);
});

it("shares same-tick writes across player wrappers and drops the snapshot on leave", () => {
  const { runtime, player, leave } = game();
  const other = { ...player }; // Same id and property store, distinct Bedrock wrapper.
  const [first, second] = runtime.readBountyBoard(player).state.slots;
  expect(runtime.acceptBounty(other, 0, first.instance)).toBe(true);
  expect(runtime.readBountyBoard(player).state.slots[0].state).toBe("active");
  expect(runtime.acceptBounty(player, 1, second.instance)).toBe(true);
  const saved = JSON.parse(other.getDynamicProperty("tzgq:bounty")!);
  expect(saved.slots.slice(0, 2)).toMatchObject([
    { instance: first.instance, state: "active" },
    { instance: second.instance, state: "active" },
  ]);
  const read = vi.spyOn(other, "getDynamicProperty");
  expect(runtime.readBountyBoard(other).state).toEqual(saved);
  expect(read).not.toHaveBeenCalled();
  leave();
  expect(runtime.readBountyBoard(other).state).toEqual(saved);
  expect(read).toHaveBeenCalledExactlyOnceWith("tzgq:bounty");
});

it("excludes unavailable bounty pools and entries on initial draws and rerolls", () => {
  const definition = { ...board, pools: [
    { id: "hidden", weight: 1, bounties: [first] },
    { id: "mixed", weight: 1, bounties: [second, third] },
  ], missingAddons: (id: string) => id === third.id ? [] : ["Missing"] };
  const { runtime, player, bag } = game(definition);
  const ids = () => runtime.readBountyBoard(player).state.slots.map(slot => slot.bountyId);
  expect(ids()).toEqual([third.id, undefined, undefined]);
  bag.setItem(0, new ItemStack("minecraft:emerald", 5));
  expect(runtime.rerollBounties(player)).toBe(true);
  expect(ids()).toEqual([third.id, undefined, undefined]);
});

it("keeps unavailable active bounties out of the event index without erasing their record", () => {
  const state = { v: 1, serial: 2, nextRefresh: 10000, slots: [
    { state: "active", bountyId: first.id, instance: 1, acceptedAt: 0, deadline: 900,
      record: { revision: 3, complete: false, conditions: {}, rewards: {} } },
    { state: "offered", bountyId: second.id, instance: 2 },
  ] };
  const definition = { ...board, maxActive: 1, missingAddons: (id: string) => id === third.id ? [] : ["Missing"] };
  const { player, runtime } = game(definition);
  player.setDynamicProperty("tzgq:bounty", JSON.stringify(state));
  runtime.bountyDeath(player);
  expect(runtime.activeBountyCampaign(player)).toBeUndefined();
  const slots = runtime.readBountyBoard(player).state.slots;
  expect(slots[0]).toEqual(state.slots[0]);
  expect(slots[1].bountyId).toBe(third.id);
  expect(runtime.acceptBounty(player, 1, slots[1].instance)).toBe(true);
  const restored = game();
  restored.player.setDynamicProperty("tzgq:bounty", player.getDynamicProperty("tzgq:bounty")!);
  expect(restored.runtime.activeBountyCampaign(restored.player)?.campaign.quests).toHaveLength(2);
  expect(restored.runtime.readBountyBoard(restored.player).state.slots[0]).toEqual(state.slots[0]);
});

it("keeps a v1 offer through both refreshes, transfers the lock and clears it on acceptance", () => {
  const { runtime, player, bag, time } = game();
  const read = () => runtime.readBountyBoard(player).state;
  const [a, b] = read().slots;
  const saved = JSON.parse(player.getDynamicProperty("tzgq:bounty")!);
  expect(saved.v).toBe(1);
  expect(saved.lock).toBeUndefined();
  expect(saved.completed).toBeUndefined();
  runtime.toggleBountyLock(player, 0, a.instance);
  runtime.toggleBountyLock(player, 1, b.instance);
  time(read().nextRefresh);
  expect(read().slots[1].instance).toBe(b.instance);
  expect(read().slots[0].instance).not.toBe(a.instance);
  bag.setItem(0, new ItemStack("minecraft:emerald", 5));
  expect(runtime.rerollBounties(player)).toBe(true);
  expect(read().slots[1].instance).toBe(b.instance);
  expect(runtime.acceptBounty(player, 1, b.instance)).toBe(true);
  expect(read().lock).toBeUndefined();
});

it("does not charge for refreshing a locked-only board", () => {
  const { runtime, player, bag } = game({ ...board, slots: 1, maxActive: 1 });
  const current = runtime.readBountyBoard(player);
  runtime.toggleBountyLock(player, 0, current.state.slots[0].instance);
  bag.setItem(0, new ItemStack("minecraft:emerald", 5));
  expect(runtime.bountyRerollStatus(player, runtime.readBountyBoard(player)).canReroll).toBe(false);
  expect(runtime.rerollBounties(player)).toBe(false);
  expect(bag.getItem(0)?.amount).toBe(5);
});

it.each(["reputation", "deleted", "addon", "pool"])("releases an ineligible lock: %s", reason => {
  const state: BoardState = {     ...pure.newBoard(0), nextRefresh: 100, serial: 1, lock: 1,
    slots: [{ state: "offered", instance: 1, bountyId: first.id }]   };
  const definition = { ...board, missingAddons: () => reason === "addon" ? ["pack"] : [] };
  pure.refreshBoard(state, definition, 1, { slots: reason === "reputation" ? 0 : 1 },
    new Map(reason === "deleted" ? [] : [[first.id, first]]), () => reason !== "pool", vi.fn(), () => 0);
  expect(state.lock).toBeUndefined();
});

it("refreshes cooling slots, either all of them or just one, and never charges for an empty draw", () => {
  const { runtime, player, bag, time } = game();
  const read = () => runtime.readBountyBoard(player).state;
  const status = (only?: number) => runtime.bountyRerollStatus(player, runtime.readBountyBoard(player), only).canReroll;
  const [a, b] = read().slots;
  bag.setItem(0, new ItemStack("minecraft:emerald", 9));
  expect(status(0)).toBe(false); // Offered slots are only redrawn by the full refresh.
  expect(runtime.acceptBounty(player, 0, a.instance)).toBe(true);
  expect(status(0)).toBe(false);
  expect(runtime.rerollBounties(player, 0)).toBe(false);
  expect(runtime.abandonBounty(player, 0, a.instance)).toBe(true);
  expect(read().slots[0].state).toBe("empty");
  expect(status(0)).toBe(true);
  expect(runtime.rerollBounties(player, 0)).toBe(true);
  expect(read().slots[0].state).toBe("offered");
  expect(read().slots[1].instance).toBe(b.instance);
  expect(bag.getItem(0)?.amount).toBe(6);
  const due = read().nextRefresh;
  time(500); // Filling one slot keeps the passive period, a full refresh restarts it.
  expect(read().nextRefresh).toBe(due);
  const again = read().slots[0].instance;
  runtime.acceptBounty(player, 0, again);
  runtime.abandonBounty(player, 0, again);
  expect(runtime.rerollBounties(player)).toBe(true);
  expect(read().nextRefresh).toBe(500 + board.refreshMinutes * 1200);
  expect(read().slots.map(slot => slot.state)).toEqual(read().slots.map(() => "offered"));

  const only = game({ ...board, slots: 2, pools: [{ id: "one", weight: 1, bounties: [board.pools[0].bounties[0]] }] } as never);
  only.bag.setItem(0, new ItemStack("minecraft:emerald", 9));
  const slots = only.runtime.readBountyBoard(only.player).state.slots;
  const empty = slots.findIndex(slot => slot.state === "empty");
  expect(only.runtime.rerollBounties(only.player, empty)).toBe(false);
  expect(only.bag.getItem(0)?.amount).toBe(9);
});

it("keeps every board's offers, timers, progress and reputation apart, and reads the old save for the first board", () => {
  const north = { ...board, id: "north", refreshMinutes: 10, reputation: { objective: "north_rep", unlocks: [] },
    pools: [{ id: "base", weight: 1, bounties: [offer("n1"), offer("n2"), offer("n3")] }] } as BountyBoard;
  // A player in the middle of a bounty, saved by a pack with a single board.
  const old = game();
  const taken = old.runtime.readBountyBoard(old.player).state.slots[0].instance;
  old.runtime.acceptBounty(old.player, 0, taken);
  const saved = old.player.getDynamicProperty("tzgq:bounty")!;

  const { runtime, player, score, conditions, time } = game([board, north]);
  player.setDynamicProperty("tzgq:bounty", saved);
  expect(runtime.readBountyBoard(player).state.slots[0]).toMatchObject({ state: "active", instance: taken });
  const there = () => runtime.readBountyBoard(player, north).state;
  // Instance numbers restart on the second board, so both boards now have the same one in progress.
  const twin = there().slots.findIndex(slot => slot.instance === taken);
  expect(runtime.acceptBounty(player, twin, taken, north)).toBe(true);
  const { campaign, scope } = runtime.activeBountyCampaign(player)!;
  expect(campaign.quests.map(quest => quest.id)).toEqual([`bounty:bounty:${taken}`, `bounty:north:${taken}`]);

  conditions.completeCondition(player, campaign, scope, campaign.quests[1], campaign.quests[1].conditions[0]);
  expect(there().slots[twin].state).toBe("ready");
  expect(runtime.readBountyBoard(player).state.slots[0].state).toBe("active");
  const done = there().slots[twin];
  done.record!.rewards.xp = { state: "claimed" };
  expect(runtime.finishBounty(player, twin, taken, north)).toBe(true);
  expect(score.of("north_rep").getScore(player)).toBe(3);
  expect(score.getScore(player)).toBeUndefined();
  expect(player.getDynamicProperty("tzgq:bounty:north")).toBeDefined();

  // Refreshing and timers change one board only.
  const before = player.getDynamicProperty("tzgq:bounty");
  expect(runtime.bountyTimerSettings(player, "refresh", 30, north)).toMatchObject({ refresh: 30 });
  expect(player.getDynamicProperty("tzgq:bounty")).toBe(before);
  expect(runtime.bountyTimerSettings(player)).toMatchObject({ refresh: 20 });
  expect(runtime.bountyBoards()).toHaveLength(2);
  expect(runtime.bountyBoards("north")).toEqual([north]);
  expect(runtime.bountyBoards("nowhere")).toEqual([]);

  // A board without an accepted bounty is not refreshed by condition checks.
  time(40000);
  const idle = player.getDynamicProperty("tzgq:bounty:north");
  runtime.activeBountyCampaign(player);
  expect(player.getDynamicProperty("tzgq:bounty:north")).toBe(idle);
  runtime.bountyDeath(player);
  expect(there().nextRefresh).toBeGreaterThan(40000);
});

it("shares reputation between boards on the same objective", () => {
  const twin = { ...board, id: "twin", pools: [{ id: "base", weight: 1, bounties: [offer("t1", { abandonReputation: 4 })] }] } as BountyBoard;
  const { runtime, player } = game([board, twin]);
  const { slots } = runtime.readBountyBoard(player, twin).state;
  const index = slots.findIndex(slot => slot.bountyId);
  runtime.acceptBounty(player, index, slots[index].instance, twin);
  runtime.abandonBounty(player, index, slots[index].instance, twin);
  expect(runtime.readBountyBoard(player).reputation).toBe(-4);
});

it("keeps the refresh timer going while the daylight cycle is off or the time is set back", () => {
  const { runtime, player, frozen, time, world } = game();
  const due = runtime.readBountyBoard(player).state.nextRefresh;
  const left = () => due - runtime.now();
  const start = left();
  time(100);
  expect(left()).toBe(start - 100);
  expect(world.getDynamicProperty("tzgq:bounty_clock")).toBeUndefined();
  for (let i = 0; i < 20; i++) { frozen(20); left(); }
  expect(left()).toBe(start - 500);
  expect(world.getDynamicProperty("tzgq:bounty_clock")).toBe(300);
  frozen(20, -80);
  expect(left()).toBe(start - 520);
  // Sleeping jumps ahead, as before.
  frozen(20, 1000);
  expect(left()).toBe(start - 1520);
});
