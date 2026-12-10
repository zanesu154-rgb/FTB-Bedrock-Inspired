import { describe, expect, it, vi } from "vitest";
import { questConfigSchema, type QuestConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { configSource } from "../../src/export/configJs";
import { DETAIL_SLOTS, detailLanguage, questDetailUi } from "../../src/export/detailUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { createBookModals } from "../../src/export/bookModals";
import { MODAL_ROWS } from "../../src/export/contract";
import { newIdentity } from "../../src/store/progressMode";
import { skinView } from "../../src/skin/vanilla-icons";
import { unwrapModal, context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { ItemStack as HarnessItemStack, loadRuntime, mockContainer } from "./chest-harness";

function makeBaseConfig(rewards: unknown[]): QuestConfig {
  return {
    schemaVersion: 2,
    campaigns: [{
      id: "c1",
      titleKey: "tzgq.campaign.c1.title",
      progressMode: "solo",
      chapters: [{
        id: "ch1",
        titleKey: "tzgq.campaign.c1.ch1",
        icon: "book",
        order: 1,
        pages: [{ id: "p1", width: 260, height: 180 }],
      }],
      quests: [
        {
          id: "q1",
          chapterId: "ch1",
          pageId: "p1",
          x: 60,
          y: 60,
          titleKey: "tzgq.campaign.c1.q1",
          descriptionKey: "tzgq.campaign.c1.q1_desc",
          icon: "book",
          deps: [],
          conditions: [{ id: "c1", type: "checkmark" }],
          rewards: rewards as QuestConfig["campaigns"][0]["quests"][0]["rewards"],
        },
        {
          id: "q2",
          chapterId: "ch1",
          pageId: "p1",
          x: 160,
          y: 60,
          titleKey: "tzgq.campaign.c1.q2",
          descriptionKey: "tzgq.campaign.c1.q2_desc",
          icon: "book",
          deps: [],
          conditions: [{ id: "c1", type: "checkmark" }],
          rewards: [{ id: "r_plain", type: "xp", amount: 5, unit: "points" }],
        },
      ],
    }],
  };
}

function makeLang(extraEn: Record<string, string> = {}, extraZh: Record<string, string> = {}) {
  return {
    en_US: {
      "tzgq.campaign.c1.title": "C1",
      "tzgq.campaign.c1.ch1": "Ch1",
      "tzgq.campaign.c1.q1": "Q1",
      "tzgq.campaign.c1.q1_desc": "Desc 1",
      "tzgq.campaign.c1.q2": "Q2",
      "tzgq.campaign.c1.q2_desc": "Desc 2",
      "tzgq.ui.item": "%2x %1",
      "tzgq.ui.points": "%2 XP",
      "tzgq.ui.levels": "%2 Levels",
      "tzgq.ui.loot_table": "Loot table: %1",
      "tzgq.ui.choice_reward": "Choose 1 of %1 rewards",
      ...extraEn,
    },
    zh_CN: {
      "tzgq.campaign.c1.title": "C1",
      "tzgq.campaign.c1.ch1": "Ch1",
      "tzgq.campaign.c1.q1": "Q1",
      "tzgq.campaign.c1.q1_desc": "说明 1",
      "tzgq.campaign.c1.q2": "Q2",
      "tzgq.campaign.c1.q2_desc": "说明 2",
      "tzgq.ui.item": "%2 个 %1",
      "tzgq.ui.points": "%2 点经验",
      "tzgq.ui.levels": "%2 级经验",
      "tzgq.ui.loot_table": "战利品表：%1",
      "tzgq.ui.choice_reward": "自选奖励（%1 选 1）",
      ...extraZh,
    },
  };
}

class MockItemStack {
  maxAmount = 64;
  constructor(public typeId: string, public amount = 1) {}
  isStackableWith(other: MockItemStack) { return this.typeId === other.typeId; }
  clone() { return new MockItemStack(this.typeId, this.amount); }
}

function createChoiceHarness(questSpec: {
  id?: string;
  progressMode?: "solo" | "team";
  rewards: unknown[];
  autoClaim?: boolean;
  repeatable?: { cooldownSec: number };
}) {
  const worldProps = new Map<string, string>();
  const world = {
    getDynamicProperty: vi.fn((k: string) => worldProps.get(k)),
    setDynamicProperty: vi.fn((k: string, v?: string) => { if (v === undefined) worldProps.delete(k); else worldProps.set(k, v); }),
  };

  const makePlayer = (id: string) => {
    const props = new Map<string, string>();
    const slots: Array<MockItemStack | undefined> = Array.from({ length: 4 }, () => undefined);
    const container = {
      size: 4,
      getItem: (i: number) => slots[i],
      setItem: (i: number, item?: MockItemStack) => { slots[i] = item; },
    };
    const spawned: Array<{ item: MockItemStack; pos: { x: number; y: number; z: number } }> = [];
    const commands: string[] = [];
    const messages: unknown[] = [];
    const tags = new Set<string>();
    return {
      id,
      isValid: true,
      typeId: "minecraft:player",
      location: { x: 0, y: 64, z: 0 },
      dimension: {
        spawnItem: vi.fn((item: MockItemStack, pos: { x: number; y: number; z: number }) => { spawned.push({ item, pos }); }),
        runCommand: vi.fn((cmd: string) => { commands.push(cmd); }),
      },
      slots,
      spawned,
      commands,
      messages,
      tags,
      getComponent: (cid: string) => cid === "minecraft:inventory" ? { container } : undefined,
      addExperience: vi.fn(),
      addLevels: vi.fn(),
      addTag: vi.fn((tag: string) => { tags.add(tag); return true; }),
      removeTag: vi.fn((tag: string) => tags.delete(tag)),
      runCommand: vi.fn((cmd: string) => { commands.push(cmd); }),
      sendMessage: vi.fn((msg: unknown) => { messages.push(msg); }),
      getDynamicProperty: vi.fn((k: string) => props.get(k)),
      setDynamicProperty: vi.fn((k: string, v?: string) => { if (v === undefined) props.delete(k); else props.set(k, v); }),
    };
  };

  const p1 = makePlayer("p1");
  const p2 = makePlayer("p2");
  const quest = {
    id: questSpec.id ?? "q1",
    chapterId: "ch1",
    pageId: "p1",
    titleKey: "tzgq.campaign.c1.q1",
    deps: [],
    conditions: [{ id: "c1", type: "checkmark" }],
    rewards: questSpec.rewards,
    autoClaim: questSpec.autoClaim,
    repeatable: questSpec.repeatable,
  };
  const campaign = {
    id: "main",
    progressMode: questSpec.progressMode ?? "solo",
    quests: [quest],
    questsById: new Map([[quest.id, quest]]),
    chapters: [{ id: "ch1" }],
  };
  const scope = questSpec.progressMode === "team"
    ? { owner: world, id: "team_1", revision: 1, parts: ["team", campaign.id, "team_1"] }
    : { owner: p1, id: p1.id, revision: 0, parts: ["solo", campaign.id] };

  const layouts = {
    main: { ch1: { p1: { details: { [quest.id]: "det_q1" } } } },
  };

  const store = loadRuntime<{
    createProgressSnapshot: (...args: unknown[]) => any;
    transact: (...args: unknown[]) => any;
    recordFor: (...args: unknown[]) => any;
    rollRepeatable: (...args: unknown[]) => any;
    stateFor: (...args: unknown[]) => string;
  }>("progress/store.js", ["createProgressSnapshot", "transact", "recordFor", "rollRepeatable", "stateFor"], { world });

  const rewardsMod = loadRuntime<{
    claim: (...args: unknown[]) => string;
    claimChoice: (...args: unknown[]) => string;
    autoClaim: (...args: unknown[]) => number;
  }>("rewards/index.js", ["claim", "claimChoice", "autoClaim"], {
    ItemStack: MockItemStack,
    inventory: (p: any) => p.getComponent("minecraft:inventory")?.container,
    layouts,
    transact: store.transact,
  });

  const detailMod = loadRuntime<{
    detailSlots: (...args: unknown[]) => Array<{ text?: string; action?: any } | undefined>;
    detailAction: (...args: unknown[]) => { pending?: any; choice?: number; execute?: any };
  }>("ui/chestDetail.js", ["detailSlots", "detailAction"], {});

  const snapshot = store.createProgressSnapshot(scope, campaign);
  store.transact(scope, campaign, quest, (rec: any, save: () => void) => {
    rec.complete = true;
    save();
  }, snapshot);

  return {
    world, p1, p2, quest, campaign, scope, store, rewardsMod, detailMod, snapshot,
    record: () => store.recordFor(scope, quest),
  };
}

describe("choice rewards schema, validation & export", () => {
  it("validates choice options count (2..4) and rejects nested composite rewards", () => {
    const { itemNames } = context();
    const skin = skinView("btb");

    // < 2 options rejected
    const tooFew = makeBaseConfig([{ id: "r1", type: "choice", options: [{ type: "xp", amount: 5, unit: "points" }] }]);
    expect(questConfigSchema.safeParse(tooFew).success).toBe(false);
    expect(validate(tooFew, { lang: makeLang(), itemNames, skin }).some(i => i.code === "reward.choice")).toBe(true);

    // > 4 options rejected
    const tooMany = makeBaseConfig([{
      id: "r1",
      type: "choice",
      options: Array.from({ length: 5 }, () => ({ type: "xp", amount: 1, unit: "points" })),
    }]);
    expect(questConfigSchema.safeParse(tooMany).success).toBe(false);
    expect(validate(tooMany, { lang: makeLang(), itemNames, skin }).some(i => i.code === "reward.choice")).toBe(true);

    // Nested random / choice rejected
    const nested = makeBaseConfig([{
      id: "r1",
      type: "choice",
      options: [
        { type: "xp", amount: 1, unit: "points" },
        { type: "random", pool: [{ reward: { type: "xp", amount: 1, unit: "points" }, weight: 1 }] },
      ],
    }]);
    expect(questConfigSchema.safeParse(nested).success).toBe(false);
    expect(validate(nested, { lang: makeLang(), itemNames, skin }).some(i => i.code === "type.unknown")).toBe(true);

    // Valid 4-option choice passes Zod, validate, and normalizes command & loot_table in configJs
    const valid = makeBaseConfig([{
      id: "r1",
      type: "choice",
      options: [
        { type: "item", itemId: "minecraft:diamond", count: 3 },
        { type: "xp", amount: 5, unit: "levels" },
        { type: "command", command: "/effect @s speed 30 1", textKey: "tzgq.campaign.c1.cmd_speed" },
        { type: "loot_table", table: "loot_tables/chests/simple_dungeon.json" },
      ],
    }]);
    expect(questConfigSchema.safeParse(valid).success).toBe(true);
    const issues = validate(valid, {
      lang: makeLang({ "tzgq.campaign.c1.cmd_speed": "Speed II" }, { "tzgq.campaign.c1.cmd_speed": "迅捷 II" }),
      itemNames,
      skin,
    });
    expect(issues.filter(i => i.severity === "error")).toEqual([]);
    expect(issues.some(i => i.code === "reward.command" && i.severity === "warning")).toBe(true);

    const exportedJs = configSource(valid);
    expect(exportedJs).toContain('"command": "effect @s speed 30 1"');
    expect(exportedJs).toContain('"table": "chests/simple_dungeon"');
  });

  it("generates choice_dialog only for quests with choice rewards, reuses d+23..26 & d+30, keeps DETAIL_SLOTS=38, and has no ' or '", async () => {
    expect(DETAIL_SLOTS).toBe(38);
    const config = makeBaseConfig([{
      id: "r_choice",
      type: "choice",
      options: [
        { type: "item", itemId: "minecraft:diamond", count: 3 },
        { type: "xp", amount: 5, unit: "levels" },
      ],
    }]);
    const lang = makeLang();
    const { itemNames } = context();
    const dLang = detailLanguage([{ id: "det_q1", quest: config.campaigns[0].quests[0] }], lang, itemNames);
    expect(dLang.zh_CN["tzgq.detail.det_q1.reward.0"]).toBe("自选奖励（2 选 1）");
    expect(dLang.en_US["tzgq.detail.det_q1.reward.0"]).toBe("Choose 1 of 2 rewards");
    expect(dLang.zh_CN["tzgq.detail.det_q1.reward.0.option.0"]).toContain("3");
    expect(dLang.en_US["tzgq.detail.det_q1.reward.0.option.1"]).toBe("5 Levels");

    const ui1 = questDetailUi(config.campaigns[0].quests[0], "det_q1", 40, dLang, undefined, "btb");
    const ui2 = questDetailUi(config.campaigns[0].quests[1], "det_q2", 40, dLang, undefined, "btb");
    const body1 = Object.assign({}, ...unwrapModal(ui1).controls![1].body.controls!);
    const body2 = Object.assign({}, ...unwrapModal(ui2).controls![1].body.controls!);

    // q1 has choice_dialog_0, q2 has none.
    expect(body1.choice_dialog_0).toBeDefined();
    expect(body2.choice_dialog_0).toBeUndefined();
    expect(body1.reward_icon_0.texture).toBe("textures/ui/icon_blackfriday");
    expect(body1.choice_dialog_0.layer).toBe(80);
    expect(body1.choice_dialog_0.collection_index).toBe(44);
    expect(JSON.stringify(body1.choice_dialog_0)).toContain("|choice:0|");
    expect(JSON.stringify(body1.choice_dialog_0)).not.toContain(" or ");

    // Shield + dialog slots d+23, d+24, d+30
    const dialogChildren = Object.assign({}, ...unwrapModal(body1.choice_dialog_0).controls);
    expect(dialogChildren.choice_shield).toMatchObject({ type: "input_panel", consume_hover_events: true });
    const inner = Object.assign({}, ...dialogChildren.dialog.controls);
    expect(inner.prompt.text).toBe("tzgq.ui.choice_prompt");
    expect(inner.option_count_0.text).toBe("3");
    expect(inner.option_count_1.text).toBe("Lv5");
    expect(inner.option_target_0.controls[1].usable.collection_index).toBe(63);
    expect(inner.option_target_1.controls[1].usable.collection_index).toBe(64);
    expect(inner.cancel.controls[2].press.collection_index).toBe(70);

    // Full pack build passes checkChestUi and does not copy icon_blackfriday.png.
    const sample = loadSampleConfig();
    sample.campaigns[0].quests[0].rewards.push({
      id: "r_choice",
      type: "choice",
      options: [
        { type: "item", itemId: "minecraft:diamond", count: 2 },
        { type: "xp", amount: 3, unit: "levels" },
      ],
    });
    const { files } = await buildPackFiles({
      config: sample,
      lang: context().lang,
      skin: skinView("btb"),
      identity: newIdentity(),
      loadFrame: loadPublicFrame,
      template: loadTemplate(),
    });
    expect([...files.keys()].some(path => path.endsWith("/icon_blackfriday.png"))).toBe(false);
    expect(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"))).not.toContain(" or ");
  });
});

describe("choice rewards runtime", () => {
  it("opening choice panel and canceling write nothing to DP, and choice_dialog clears other button slots", () => {
    const h = createChoiceHarness({
      rewards: [
        {
          id: "r_choice",
          type: "choice",
          options: [
            { type: "item", itemId: "minecraft:diamond", count: 2 },
            { type: "xp", amount: 5, unit: "levels" },
          ],
        },
        { id: "r_other", type: "xp", amount: 10, unit: "points" },
      ],
    });
    const writesBefore = h.p1.setDynamicProperty.mock.calls.length;

    const normalSlots = h.detailMod.detailSlots(h.quest, h.record(), "claimable");
    expect(normalSlots[23]?.action).toMatchObject({ kind: "choice_open", rewardIndex: 0 });
    expect(normalSlots[24]?.action).toMatchObject({ kind: "claim" });

    const opened = h.detailMod.detailAction(normalSlots[23]!.action, undefined, h.record().revision, 0);
    expect(opened.choice).toBe(0);
    expect(opened.execute).toBeUndefined();

    const choiceSlots = h.detailMod.detailSlots(h.quest, h.record(), "claimable", undefined, () => 0, 0, () => undefined, opened.choice);
    expect(choiceSlots[4]).toEqual({ text: "|choice:0|" });
    expect(choiceSlots[23]?.action).toMatchObject({ kind: "choice_pick", rewardIndex: 0, optionIndex: 0, revision: h.record().revision, cycle: 0 });
    expect(choiceSlots[24]?.action).toMatchObject({ kind: "choice_pick", rewardIndex: 0, optionIndex: 1, revision: h.record().revision, cycle: 0 });
    expect(choiceSlots[30]?.action).toMatchObject({ kind: "choice_cancel" });
    // Other buttons (back, inspect, confirm, unused reward slots) are cleared.
    expect(choiceSlots[0]).toBeUndefined();
    expect(choiceSlots[1]).toBeUndefined();
    expect(choiceSlots[25]).toBeUndefined();
    expect(choiceSlots[29]).toBeUndefined();

    // Cancel returns empty state and never writes DP.
    const canceled = h.detailMod.detailAction(choiceSlots[30]!.action, undefined, h.record().revision, 0);
    expect(canceled.choice).toBeUndefined();
    expect(canceled.execute).toBeUndefined();
    expect(h.p1.setDynamicProperty.mock.calls.length).toBe(writesBefore);
    expect(h.record().rewards.r_choice).toBeUndefined();
  });

  it("locks selected option, sends reward_got to claimer only, rejects concurrent/second picks, and rejects stale revision", () => {
    const h = createChoiceHarness({
      progressMode: "team",
      rewards: [{
        id: "r_choice",
        type: "choice",
        options: [
          { type: "item", itemId: "minecraft:diamond", count: 2 },
          { type: "xp", amount: 5, unit: "levels" },
        ],
      }],
    });

    // Stale revision action is rejected by detailAction.
    const choiceSlots = h.detailMod.detailSlots(h.quest, h.record(), "claimable", undefined, () => 0, 0, () => undefined, 0);
    const stale = h.detailMod.detailAction(choiceSlots[24]!.action, undefined, h.record().revision + 1, 0);
    expect(stale.execute).toBeUndefined();

    // Valid revision passes detailAction and claims option 1 for p1.
    const fresh = h.detailMod.detailAction(choiceSlots[24]!.action, undefined, h.record().revision, 0);
    expect(fresh.execute?.optionIndex).toBe(1);
    const res1 = h.rewardsMod.claimChoice(h.p1, h.campaign, h.scope, h.quest, h.quest.rewards[0], 1, h.snapshot);
    expect(res1).toBe("success");
    expect(h.p1.addLevels).toHaveBeenCalledWith(5);
    expect(h.record().rewards.r_choice).toMatchObject({ state: "claimed", choice: 1, player: "p1" });
    expect(h.p1.messages).toContainEqual({
      translate: "tzgq.ui.reward_got",
      with: { rawtext: [{ translate: "tzgq.detail.det_q1.reward.0.option.1" }] },
    });
    expect(h.p2.messages).toEqual([]);

    // Second pick (concurrent teammate or same player trying another option) returns "claimed" and grants nothing.
    expect(h.rewardsMod.claimChoice(h.p2, h.campaign, h.scope, h.quest, h.quest.rewards[0], 0, h.snapshot)).toBe("claimed");
    expect(h.p2.slots[0]).toBeUndefined();
    expect(h.p2.addLevels).not.toHaveBeenCalled();
    expect(h.record().rewards.r_choice.choice).toBe(1);
  });

  it("keeps pending without retrying on grant error, writes claimed before command/loot_table, and allows re-choosing on repeatable cycle", () => {
    const h = createChoiceHarness({
      repeatable: { cooldownSec: 1 },
      rewards: [
        {
          id: "r_err",
          type: "choice",
          options: [
            { type: "xp", amount: 5, unit: "levels" },
            { type: "command", command: "effect @s speed 30 1", textKey: "t.cmd" },
          ],
        },
        {
          id: "r_cmd",
          type: "choice",
          options: [
            { type: "command", command: "effect @s speed 30 1", textKey: "t.cmd" },
            { type: "loot_table", table: "chests/simple_dungeon" },
          ],
        },
      ],
    });

    // Grant error on xp option leaves pending and refuses retry.
    h.p1.addLevels.mockImplementationOnce(() => { throw new Error("xp boom"); });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(h.rewardsMod.claimChoice(h.p1, h.campaign, h.scope, h.quest, h.quest.rewards[0], 0, h.snapshot)).toBe("pending");
    warn.mockRestore();
    expect(h.record().rewards.r_err).toMatchObject({ state: "pending", choice: 0 });
    expect(h.rewardsMod.claimChoice(h.p1, h.campaign, h.scope, h.quest, h.quest.rewards[0], 1, h.snapshot)).toBe("pending");
    expect(h.p1.runCommand).not.toHaveBeenCalled();

    // Command option writes claimed BEFORE executing via dimension.runCommand, and cleans up temp tag.
    let stateDuringCmd: string | undefined;
    let tagCountDuringCmd = 0;
    h.p1.dimension.runCommand.mockImplementationOnce((cmd: string) => {
      stateDuringCmd = h.record().rewards.r_cmd?.state;
      tagCountDuringCmd = h.p1.tags.size;
      h.p1.commands.push(cmd);
    });
    expect(h.rewardsMod.claimChoice(h.p1, h.campaign, h.scope, h.quest, h.quest.rewards[1], 0, h.snapshot)).toBe("success");
    expect(stateDuringCmd).toBe("claimed");
    expect(tagCountDuringCmd).toBe(1);
    expect(h.p1.tags.size).toBe(0);
    expect(h.p1.runCommand).not.toHaveBeenCalled();
    expect(h.p1.commands).toHaveLength(1);
    expect(h.p1.commands[0]).toMatch(/^execute as @a\[tag=tzgq_cmd_[a-z0-9]+\] at @s run effect @s speed 30 1$/);

    // Repeatable quest with single choice reward can re-choose in next cycle.
    const h2 = createChoiceHarness({
      repeatable: { cooldownSec: 1 },
      rewards: [{
        id: "r1",
        type: "choice",
        options: [
          { type: "xp", amount: 10, unit: "points" },
          { type: "xp", amount: 2, unit: "levels" },
        ],
      }],
    });
    expect(h2.rewardsMod.claimChoice(h2.p1, h2.campaign, h2.scope, h2.quest, h2.quest.rewards[0], 0, h2.snapshot)).toBe("success");
    expect(h2.record().rewards.r1).toMatchObject({ state: "claimed", choice: 0 });
    h2.store.rollRepeatable(h2.scope, h2.campaign, h2.quest, h2.snapshot, Date.now() + 5000);
    h2.store.transact(h2.scope, h2.campaign, h2.quest, (rec: any, save: () => void) => { rec.complete = true; save(); }, h2.snapshot);
    expect(h2.rewardsMod.claimChoice(h2.p1, h2.campaign, h2.scope, h2.quest, h2.quest.rewards[0], 1, h2.snapshot)).toBe("success");
    expect(h2.record().rewards.r1).toMatchObject({ state: "claimed", choice: 1 });
    expect(h2.p1.addLevels).toHaveBeenCalledWith(2);
  });

  it("autoClaim and claimChapter skip choice rewards, leave quest claimable, and emit choice_pending once", () => {
    // 1. autoClaim skips choice, claims non-choice, keeps quest claimable.
    const h = createChoiceHarness({
      autoClaim: true,
      rewards: [
        { id: "r_xp", type: "xp", amount: 10, unit: "points" },
        {
          id: "r_choice",
          type: "choice",
          options: [
            { type: "item", itemId: "minecraft:diamond", count: 1 },
            { type: "xp", amount: 1, unit: "levels" },
          ],
        },
      ],
    });
    expect(h.rewardsMod.autoClaim(h.p1, h.campaign, h.scope, h.quest, h.snapshot)).toBe(1);
    expect(h.p1.addExperience).toHaveBeenCalledWith(10);
    expect(h.record().rewards.r_xp.state).toBe("claimed");
    expect(h.record().rewards.r_choice).toBeUndefined();
    expect(h.store.stateFor(h.scope, h.campaign, h.quest, undefined, h.snapshot)).toBe("claimable");

    // 2. claimChapter skips choice rewards and sends choice_pending once (without 'success' spam).
    const modalStart = 90;
    const rewardXp = { id: "r_xp", type: "xp", amount: 5, unit: "points" };
    const rewardChoice = { id: "r_choice", type: "choice", options: [{ type: "xp", amount: 1, unit: "points" }, { type: "xp", amount: 2, unit: "points" }] };
    const q = { id: "ready", chapterId: "chapter", rewards: [rewardXp, rewardChoice] };
    const rec = { complete: true, rewards: {} };
    const claimSpy = vi.fn(() => "success");
    const sendMessage = vi.fn();
    const scope = { id: "solo", revision: 0 };
    const runtime = loadRuntime<{
      activate: (view: unknown, action: { kind: string }) => void;
      pollModal: (view: unknown) => void;
    }>("ui/chest.js", ["activate", "pollModal"], {
      key: () => "", read: () => ({}), write: vi.fn(), ItemStack: HarnessItemStack, modalStart, bookModals: createBookModals(),
      dependencyState: vi.fn(), scopeFor: () => scope, recordFor: () => rec, claim: claimSpy, ui: (id: string) => id,
      inspect: vi.fn(), layouts: { campaign: { chapter: { page: {} } } }, chestSlots: () => [{ text: "page:sample" }],
    });
    const container = mockContainer(500);
    const player = { sendMessage, getComponent: () => undefined };
    const view = {
      container, player, scope,
      campaign: { id: "campaign", quests: [q], questsById: new Map([[q.id, q]]) },
      chapter: { id: "chapter" },
      page: { id: "page" },
      slots: [],
    };
    runtime.activate(view, { kind: "claim_all" });
    container.setItem(modalStart + MODAL_ROWS);
    runtime.pollModal(view);
    expect(claimSpy).toHaveBeenCalledTimes(1);
    expect(claimSpy).toHaveBeenCalledWith(player, view.campaign, scope, q, rewardXp, expect.any(Object));
    expect(sendMessage).not.toHaveBeenCalledWith("success");
    expect(sendMessage).toHaveBeenCalledWith("choice_pending");
  });
});
