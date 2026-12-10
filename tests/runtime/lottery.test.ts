import { describe, expect, it, vi } from "vitest";
import { ItemStack as HarnessItemStack, loadRuntime } from "./chest-harness";
import * as mirror from "../../src/export/lottery";

type Lottery = { rewardIndex: number; position: number; phase: string; next: number; pick?: number; step?: number };

const runtimeLottery = loadRuntime<typeof mirror>("ui/lottery.js",
  ["LOTTERY_IDLE_TICKS", "lotteryDelays", "lotteryRare", "lotteryStart", "lotteryTag"], {});

const pool = [
  { reward: { type: "xp", amount: 1, unit: "points" }, weight: 5 },
  { reward: { type: "xp", amount: 2, unit: "points" }, weight: 5 },
  { reward: { type: "xp", amount: 3, unit: "points" }, weight: 1 },
];
const random = { id: "r_lot", type: "random", pool };
const quest = { id: "q1", conditions: [{ id: "c1", type: "checkmark" }], rewards: [random] };

describe("lottery helpers", () => {
  it("match the TypeScript mirror", () => {
    expect(runtimeLottery.LOTTERY_IDLE_TICKS).toBe(mirror.LOTTERY_IDLE_TICKS);
    expect(runtimeLottery.lotteryDelays()).toEqual(mirror.lotteryDelays());
    for (const [rewardIndex, position, phase, options] of [
      [0, 3, "idle", { canSpin: true }], [1, 0, "idle", {}], [2, 7, "spin", {}], [0, 2, "done", { rare: true }],
    ] as const) {
      expect(runtimeLottery.lotteryTag(rewardIndex, position, phase, options)).toBe(mirror.lotteryTag(rewardIndex, position, phase, options));
    }
    expect(runtimeLottery.lotteryRare(pool)).toEqual([2]);
    expect(mirror.lotteryRare(pool.map(entry => ({ ...entry, weight: 1 })))).toEqual([]);
  });

  it("starts the spin so its last step lands on the pick", () => {
    const steps = mirror.lotteryDelays().length;
    for (let size = 1; size <= 8; size++) for (let pick = 0; pick < size; pick++) {
      expect((mirror.lotteryStart(pick, size) + steps) % size).toBe(pick);
    }
    // Slows from one tick and ends on 10, 13, 17: 18 steps, 88 ticks.
    expect(mirror.lotteryDelays().slice(0, 2)).toEqual([1, 1]);
    expect(mirror.lotteryDelays().slice(-3)).toEqual([10, 13, 17]);
    expect(mirror.lotteryDelays().reduce((sum, gap) => sum + gap, 0)).toBe(88);
  });
});

describe("lottery panel slots", () => {
  const detail = loadRuntime<{ detailSlots: (...args: unknown[]) => Array<{ text: string; action?: Record<string, unknown> } | undefined> }>(
    "ui/chestDetail.js", ["detailSlots"], {});
  const slots = (record: unknown, state: string, lottery?: Partial<Lottery>) =>
    detail.detailSlots(quest, record, state, undefined, undefined, 0, undefined, undefined, undefined,
      lottery && { rewardIndex: 0, position: 0, phase: "idle", ...lottery });

  it("opens from the dice in every state, spins only when the reward is available", () => {
    for (const state of ["locked", "active"]) {
      expect(slots({ complete: false, conditions: {}, rewards: {} }, state)[23]?.action).toMatchObject({ kind: "lottery_open", rewardIndex: 0 });
      const view = slots({ complete: false, conditions: {}, rewards: {} }, state, {});
      expect(view[4]?.text).toBe("|lottery:0||lot:00||lot_idle||lot_view|");
      expect(view[29]).toBeUndefined();
      expect(view[30]?.action?.kind).toBe("lottery_back");
    }
    const open = slots({ complete: true, conditions: {}, rewards: {} }, "claimable", { position: 1 });
    expect(open[4]?.text).toBe("|lottery:0||lot:01||lot_idle||lot_can|");
    expect(open[29]?.action).toMatchObject({ kind: "lottery_spin", rewardIndex: 0 });
    expect(open[0]).toBeUndefined(); // the detail's own buttons wait behind the panel
  });

  it("offers skip while spinning and OK when stopped, gold on a rare pick", () => {
    const record = { complete: true, conditions: {}, rewards: { r_lot: { state: "claimed", pick: 2 } } };
    const spinning = slots(record, "complete", { phase: "spin", position: 4 % 3 });
    expect(spinning[4]?.text).toBe("|lottery:0||lot:01||lot_spin|");
    expect(spinning[23]?.action?.kind).toBe("lottery_skip");
    const done = slots(record, "complete", { phase: "done", position: 2 });
    expect(done[4]?.text).toBe("|lottery:0||lot:02||lot_done||lot_rare|");
    expect(done[24]?.action?.kind).toBe("lottery_ok");
  });

  it("keeps the confirm flow when the animation is off", () => {
    const plain = { ...quest, rewards: [{ ...random, animation: false }] };
    const result = detail.detailSlots(plain, { complete: true, conditions: {}, rewards: {} }, "claimable");
    expect(result[23]?.action?.kind).toBe("claim");
    expect(detail.detailSlots(plain, { complete: false, conditions: {}, rewards: {} }, "active")[23]).toBeUndefined();
  });
});

describe("lottery runtime", () => {
  function harness(pick = 2) {
    const record: { complete: boolean; conditions: object; rewards: Record<string, { state: string; pick?: number }>; revision: number } =
      { complete: true, conditions: {}, rewards: {}, revision: 1 };
    const claim = vi.fn(() => { record.rewards.r_lot = { state: "claimed", pick }; return "success"; });
    const system = { currentTick: 100 };
    const runtime = loadRuntime<{
      lotteryAction: (view: unknown, action: Record<string, unknown>, snapshot?: unknown) => void;
      lotteryTick: (view: unknown) => boolean;
    }>("ui/chest.js", ["lotteryAction", "lotteryTick"], {
      system, key: () => "", read: () => ({}), write: vi.fn(), ItemStack: HarnessItemStack, modalStart: 0, bookModals: {},
      dependencyState: vi.fn(), scopeFor: () => ({ id: "solo" }), recordFor: () => record, claim, ui: (id: string) => id,
      inspect: vi.fn(), layouts: {}, chestSlots: () => [],
    });
    const player = { playSound: vi.fn(), sendMessage: vi.fn() };
    const view = { player, scope: { id: "solo", revision: 0 }, campaign: { id: "c", quests: [quest], questsById: new Map([["q1", quest]]) },
      detail: { quest } as { quest: typeof quest; lottery?: Lottery } };
    return { runtime, view, claim, system, player, record };
  }

  it("idles, then claims on spin and stops on the claimed pick", () => {
    const h = harness(2);
    h.runtime.lotteryAction(h.view, { kind: "lottery_open", entry: random, rewardIndex: 0 });
    expect(h.view.detail.lottery).toMatchObject({ phase: "idle", position: 0 });
    h.system.currentTick += mirror.LOTTERY_IDLE_TICKS;
    expect(h.runtime.lotteryTick(h.view)).toBe(true);
    expect(h.view.detail.lottery!.position).toBe(1);

    h.runtime.lotteryAction(h.view, { kind: "lottery_spin", entry: random, rewardIndex: 0 });
    expect(h.claim).toHaveBeenCalledTimes(1);
    expect(h.view.detail.lottery).toMatchObject({ phase: "spin", pick: 2 });
    for (let guard = 0; guard < 1000 && h.view.detail.lottery!.phase === "spin"; guard++) {
      h.system.currentTick++;
      h.runtime.lotteryTick(h.view);
    }
    expect(h.view.detail.lottery).toMatchObject({ phase: "done", position: 2 });
    // Rare pick (lowest weight): level-up plus totem.
    expect(h.player.playSound).toHaveBeenCalledWith("random.totem", expect.any(Object));
    expect(h.claim).toHaveBeenCalledTimes(1);
  });

  it("skips straight to the result, and closing keeps the reward", () => {
    const h = harness(0);
    h.runtime.lotteryAction(h.view, { kind: "lottery_open", entry: random, rewardIndex: 0 });
    h.runtime.lotteryAction(h.view, { kind: "lottery_spin", entry: random, rewardIndex: 0 });
    h.runtime.lotteryAction(h.view, { kind: "lottery_skip" });
    expect(h.view.detail.lottery).toMatchObject({ phase: "done", position: 0 });
    expect(h.player.playSound).not.toHaveBeenCalledWith("random.totem", expect.any(Object));
    h.runtime.lotteryAction(h.view, { kind: "lottery_ok" });
    expect(h.view.detail.lottery).toBeUndefined();
    expect(h.record.rewards.r_lot).toMatchObject({ state: "claimed", pick: 0 });
  });

  it("reopening a claimed reward shows the pick without spinning again", () => {
    const h = harness(1);
    h.record.rewards.r_lot = { state: "claimed", pick: 1 };
    h.runtime.lotteryAction(h.view, { kind: "lottery_open", entry: random, rewardIndex: 0 });
    expect(h.view.detail.lottery).toMatchObject({ phase: "idle", position: 1 });
    expect(h.claim).not.toHaveBeenCalled();
  });
});
