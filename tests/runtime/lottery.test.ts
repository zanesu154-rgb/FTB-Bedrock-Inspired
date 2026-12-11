import { describe, expect, it, vi } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { usedVanillaIcons } from "../../src/export/releaseIcons";
import type { QuestConfig } from "../../src/schema/quest";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadTemplate, minimal } from "../helpers";
import { ItemStack as HarnessItemStack, loadRuntime } from "./chest-harness";
import * as mirror from "../../src/export/lottery";

type Lottery = { rewardIndex: number; position: number; sub?: number; phase: string; pick?: number; started?: number; distance?: number; art?: string[] };

const runtimeLottery = loadRuntime<typeof mirror>("ui/lottery.js",
  ["LOTTERY_SUB", "LOTTERY_SPIN_TICKS", "LOTTERY_RARITIES", "lotteryBigWin", "lotteryDistance", "lotteryFrame", "lotteryTag"], {});

const pool = [
  { reward: { type: "xp", amount: 1, unit: "points" }, weight: 5 },
  { reward: { type: "xp", amount: 2, unit: "points", rarity: "rare" }, weight: 5 },
  { reward: { type: "xp", amount: 3, unit: "points", rarity: "legend" }, weight: 1 },
];
const random = { id: "r_lot", type: "random", pool };
const quest = { id: "q1", conditions: [{ id: "c1", type: "checkmark" }], rewards: [random] };

describe("lottery helpers", () => {
  it("match the TypeScript mirror", () => {
    expect(runtimeLottery.LOTTERY_SPIN_TICKS).toBe(120);
    expect(runtimeLottery.LOTTERY_RARITIES).toEqual([...mirror.LOTTERY_RARITIES]);
    for (const [rewardIndex, position, sub, phase, options] of [
      [0, 3, 0, "idle", { canSpin: true }], [1, 0, 0, "idle", {}], [2, 7, 3, "spin", {}], [0, 2, 0, "done", {}],
    ] as const) {
      expect(runtimeLottery.lotteryTag(rewardIndex, position, sub, phase, options)).toBe(mirror.lotteryTag(rewardIndex, position, sub, phase, options));
    }
    for (let tick = 0; tick <= 130; tick += 7) expect(runtimeLottery.lotteryFrame(tick, 32, 3)).toEqual(mirror.lotteryFrame(tick, 32, 3));
    expect(runtimeLottery.lotteryBigWin("epic") && runtimeLottery.lotteryBigWin("legend") && !runtimeLottery.lotteryBigWin("rare")).toBe(true);
  });

  it("slides a quarter cell at a time and stops on the pick after 6 s", () => {
    for (let size = 1; size <= 8; size++) for (let pick = 0; pick < size; pick++) {
      const distance = mirror.lotteryDistance(pick, size);
      expect(distance).toBeGreaterThanOrEqual(30);
      expect(mirror.lotteryFrame(mirror.LOTTERY_SPIN_TICKS, distance, size)).toMatchObject({ position: pick, sub: 0 });
    }
    // Eases out: fast at first, under a quarter cell a tick at the end.
    const quarters = (tick: number) => { const f = mirror.lotteryFrame(tick, 32, 3); return f.cells * 4 + f.sub; };
    expect(quarters(1) - quarters(0)).toBeGreaterThanOrEqual(2);
    expect(quarters(119) - quarters(118)).toBeLessThanOrEqual(1);
    expect(mirror.lotteryTag(0, 2, 3, "spin")).toBe("|lottery:0||lot:02||lot_q3||lot_spin||lot_roll|");
  });
});

describe("lottery panel slots", () => {
  const detail = loadRuntime<{ detailSlots: (...args: unknown[]) => Array<{ text: string; action?: Record<string, unknown> } | undefined> }>(
    "ui/chestDetail.js", ["detailSlots"], {});
  const slots = (record: unknown, state: string, lottery?: Partial<Lottery>) =>
    detail.detailSlots(quest, record, state, undefined, undefined, 0, undefined, undefined, undefined,
      lottery && { rewardIndex: 0, position: 0, phase: "idle", ...lottery });

  it("uses the exported golden carrot art and uncommon frame after an iron ingot win", async () => {
    const config = minimal();
    config.campaigns[0].quests[0].rewards = [
      { id: "draw", type: "random", pool: [
        { weight: 6, reward: { type: "item", itemId: "minecraft:golden_carrot", count: 8 } },
        { weight: 3, reward: { type: "item", itemId: "minecraft:iron_ingot", count: 3, rarity: "uncommon" } },
      ] },
      { id: "quiet", type: "random", animation: false, pool: [{ weight: 1, reward: { type: "xp", unit: "points", amount: 1 } }] },
    ];
    expect(usedVanillaIcons(config)).toContain("minecraft:golden_carrot");
    const png = encodePNG(new Uint8Array(64 * 64 * 4).fill(255), 64, 64);
    const input = { config, ...context(), template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() };
    const { files } = await buildPackFiles({ ...input, releaseIcons: new Map([["minecraft:golden_carrot", png]]) });
    const read = (name: string) => new TextDecoder().decode(files.get(`Quests_BP/scripts/${name}`));
    const configText = read("config/quests_config.js");
    const exported = JSON.parse(configText.slice("export default ".length, -2)) as QuestConfig;
    const exportedQuest = exported.campaigns[0].quests[0];
    expect(exportedQuest.rewards[1]).toMatchObject({ animation: false });
    const artText = read("generated/lottery.js");
    const art = JSON.parse(artText.slice("export const lotteryArt = ".length, -2))["trail/ready/draw"];
    expect(art[0]).toBe("textures/tzgq/icons/golden_carrot");
    expect(files.get(`Quests_RP/${art[0]}.png`)).toEqual(png);
    expect(files.has("Quests_RP/textures/tzgq/lot_frame_1.png")).toBe(true);
    const result = detail.detailSlots(exportedQuest, { complete: true, conditions: {}, rewards: { draw: { state: "claimed", pick: 1 } } },
      "complete", undefined, undefined, 0, undefined, undefined, undefined, { rewardIndex: 0, position: 1, phase: "done", art });
    expect(result[4]?.text).toContain("|rar:1|");
    expect(result[18]?.text).toBe(art[0]);

    const noRelease = await buildPackFiles(input);
    const fallback = new TextDecoder().decode(noRelease.files.get("Quests_BP/scripts/generated/lottery.js"));
    expect(fallback).toContain("textures/items/carrot_golden");
  });

  it("opens from the dice in every state, spins only when the reward is available", () => {
    for (const state of ["locked", "active"]) {
      expect(slots({ complete: false, conditions: {}, rewards: {} }, state)[23]?.action).toMatchObject({ kind: "lottery_open", rewardIndex: 0 });
      const view = slots({ complete: false, conditions: {}, rewards: {} }, state, {});
      expect(view[4]?.text).toBe("|lottery:0||lot:00||lot_q0||lot_idle||lot_view|");
      expect(view[29]).toBeUndefined();
      expect(view[30]?.action?.kind).toBe("lottery_back");
    }
    const open = slots({ complete: true, conditions: {}, rewards: {} }, "claimable", { position: 1 });
    expect(open[4]?.text).toBe("|lottery:0||lot:01||lot_q0||lot_idle||lot_can|");
    expect(open[29]?.action).toMatchObject({ kind: "lottery_spin", rewardIndex: 0 });
    expect(open[0]).toBeUndefined(); // the detail's own buttons wait behind the panel
  });

  it("offers skip while spinning and OK when stopped", () => {
    const record = { complete: true, conditions: {}, rewards: { r_lot: { state: "claimed", pick: 2 } } };
    const spinning = slots(record, "complete", { phase: "spin", position: 1, sub: 2 });
    expect(spinning[4]?.text).toBe("|lottery:0||lot:01||lot_q2||lot_spin||lot_roll|");
    expect(spinning[23]?.action?.kind).toBe("lottery_skip");
    // Six rolling cells around the pointer, from the exported art (frame + icon paths).
    const withArt = slots(record, "complete", { phase: "spin", position: 1, sub: 0, art: ["A", "B", "C"] } as Partial<Lottery>);
    expect([17, 18, 19, 20, 21, 22].map(index => withArt[index]?.text)).toEqual(["C", "A", "B", "C", "A", "B"]);
    // Stopped on the legendary entry: its frame replaces the common one in the middle.
    expect(slots(record, "complete", { phase: "done", position: 1 })[4]?.text).toBe("|lottery:0||lot:01||lot_q0||lot_done||lot_roll||rar:2|");
    expect(slots(record, "complete", { phase: "spin", position: 2 })[4]?.text).not.toContain("|rar:");
    const done = slots(record, "complete", { phase: "done", position: 2 });
    expect(done[4]?.text).toBe("|lottery:0||lot:02||lot_q0||lot_done||lot_roll||rar:4|");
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
    }>("ui/chest.js", ["lotteryAction", "lotteryTick"], { lotteryArt: {},
      system, key: () => "", read: () => ({}), write: vi.fn(), ItemStack: HarnessItemStack, modalStart: 0, bookModals: {},
      dependencyState: vi.fn(), scopeFor: () => ({ id: "solo" }), recordFor: () => record, claim, ui: (id: string) => id,
      inspect: vi.fn(), layouts: {}, chestSlots: () => [],
    });
    const player = { playSound: vi.fn(), sendMessage: vi.fn() };
    const view = { player, scope: { id: "solo", revision: 0 }, campaign: { id: "c", quests: [quest], questsById: new Map([["q1", quest]]) },
      detail: { quest } as { quest: typeof quest; lottery?: Lottery } };
    return { runtime, view, claim, system, player, record };
  }

  it("idles without script updates, then claims on spin and slides onto the claimed pick", () => {
    const h = harness(2);
    h.runtime.lotteryAction(h.view, { kind: "lottery_open", entry: random, rewardIndex: 0 });
    expect(h.view.detail.lottery).toMatchObject({ phase: "idle", position: 0, sub: 0 });
    h.system.currentTick += 40;
    expect(h.runtime.lotteryTick(h.view)).toBe(false);

    h.runtime.lotteryAction(h.view, { kind: "lottery_spin", entry: random, rewardIndex: 0 });
    expect(h.claim).toHaveBeenCalledTimes(1);
    expect(h.view.detail.lottery).toMatchObject({ phase: "spin", pick: 2 });
    const subs = new Set<number>();
    for (let guard = 0; guard < 200 && h.view.detail.lottery!.phase === "spin"; guard++) {
      h.system.currentTick++;
      h.runtime.lotteryTick(h.view);
      subs.add(h.view.detail.lottery!.sub ?? 0);
    }
    expect(h.view.detail.lottery).toMatchObject({ phase: "done", position: 2, sub: 0 });
    expect([...subs].sort()).toEqual([0, 1, 2, 3]);
    // Legendary pick: level-up plus totem.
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

  it("reopening a claimed reward only looks", () => {
    const h = harness(1);
    h.record.rewards.r_lot = { state: "claimed", pick: 1 };
    h.runtime.lotteryAction(h.view, { kind: "lottery_open", entry: random, rewardIndex: 0 });
    expect(h.view.detail.lottery).toMatchObject({ phase: "idle" });
    expect(h.claim).not.toHaveBeenCalled();
  });
});
