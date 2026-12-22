import { describe, expect, it, vi } from "vitest";
import { parseItemRewardCount, questConfigSchema } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { canonicalize } from "../../src/export/configJs";
import { detailLanguage, questDetailUi } from "../../src/export/detailUi";
import { prototypeSkin } from "../../src/skin/vanilla-icons";
import { loadRuntime } from "./chest-harness";

function makeConfig(rewards: unknown[]) {
  return {
    schemaVersion: 2,
    campaigns: [{
      id: "main",
      titleKey: "tzgq.campaign.main.title",
      progressMode: "solo",
      chapters: [{
        id: "ch1",
        titleKey: "tzgq.campaign.main.ch1",
        icon: "book",
        order: 1,
        pages: [{ id: "p1", width: 158, height: 120 }],
      }],
      quests: [{
        id: "q1",
        chapterId: "ch1",
        pageId: "p1",
        x: 40,
        y: 40,
        titleKey: "tzgq.campaign.main.q1",
        descriptionKey: "tzgq.campaign.main.q1_desc",
        icon: "book",
        deps: [],
        conditions: [{ id: "c1", type: "checkmark" }],
        rewards,
      }],
    }],
  };
}

describe("rewards-v2 schema, validation, normalization, and detail UI", () => {
  it("exports the same item count range for direct, choice and random rewards", () => {
    expect(parseItemRewardCount(" 02 - 006 ")).toBe("2-6");
    expect(parseItemRewardCount("3")).toBe(3);
    expect(parseItemRewardCount("2-2")).toBe("2-2");
    for (const count of ["6-2", "0-5", "1.5-4", "2-", "1-9007199254740992", "1-3-5"]) {
      expect(parseItemRewardCount(count)).toBeUndefined();
      expect(questConfigSchema.safeParse(makeConfig([
        { id: "item", type: "item", itemId: "minecraft:apple", count },
      ])).success).toBe(false);
    }
    const item = { type: "item", itemId: "minecraft:apple", count: "2-6" };
    const rewards = [
      { ...item, id: "item" },
      { id: "choice", type: "choice", options: [item, { ...item, count: 3 }] },
      { id: "draw", type: "random", pool: [{ reward: item, weight: 1 }] },
    ];
    const config = questConfigSchema.parse(makeConfig(rewards));
    expect(canonicalize(config)).toMatchObject({ campaigns: [{ quests: [{ rewards }] }] });
    const quest = config.campaigns[0].quests[0];
    const lang = detailLanguage([{ id: quest.id, quest }], {
      en_US: { "tzgq.ui.item": "Reward %2 × %1" }, zh_CN: { "tzgq.ui.item": "奖励 %2 个%1" },
    });
    expect(lang.zh_CN["tzgq.detail.q1.reward.0"]).toContain("2-6");
    for (const path of ["1.option.0", "2.pool.0"]) {
      expect(lang.zh_CN[`tzgq.detail.q1.reward.${path}`]).toContain("2-6");
      expect(lang.zh_CN[`tzgq.detail.q1.reward.${path}.received`]).toContain("奖励 %1 个");
    }
    const ui = JSON.stringify(questDetailUi(quest, quest.id, 10, lang));
    for (const badge of ["reward_count_0", "option_count_0", "lottery_count_0"]) {
      expect(ui).toMatch(new RegExp(`"${badge}":\\{[^}]*"text":"2-6"`));
    }
    const random = quest.rewards[2];
    if (random.type !== "random" || random.pool[0].reward.type !== "item") throw Error("Expected a random item reward");
    random.pool[0].reward.count = "6-2";
    expect(validate(config, { lang, skin: prototypeSkin() })).toContainEqual(expect.objectContaining({
      code: "count.invalid", loc: expect.objectContaining({ field: "rewards.2.pool.0.reward.count" }),
    }));
  });

  it("shows scoreboard rewards by objective or display name and rejects 0", () => {
    const config = questConfigSchema.parse(makeConfig([
      { id: "a", type: "scoreboard", objective: "coins", amount: 5 },
      { id: "b", type: "scoreboard", objective: "coins", amount: -2, textKey: "tzgq.campaign.main.gold", rarity: "rare" },
      { id: "c", type: "choice", options: [{ type: "scoreboard", objective: "karma", amount: 1 }, { type: "xp", amount: 1, unit: "points" }] },
    ]));
    const quest = config.campaigns[0].quests[0];
    const lang = { en_US: { "tzgq.campaign.main.gold": "Gold" }, zh_CN: { "tzgq.campaign.main.gold": "金币" } };
    const text = detailLanguage([{ id: "q1", quest }], lang);
    expect(text.en_US["tzgq.detail.q1.reward.0"]).toBe("coins +5");
    expect(text.zh_CN["tzgq.detail.q1.reward.1"]).toMatch(/^§.金币§r -2$/);
    expect(text.en_US["tzgq.detail.q1.reward.2.option.0"]).toBe("karma +1");
    expect(canonicalize(config)).toMatchObject({ campaigns: [{ quests: [{ rewards: quest.rewards }] }] });
    const issue = expect.objectContaining({ code: "count.invalid", loc: expect.objectContaining({ field: "rewards.0.amount" }) });
    expect(validate(config, { lang, skin: prototypeSkin() })).not.toContainEqual(issue);
    (quest.rewards[0] as { amount: number }).amount = 0;
    expect(validate(config, { lang, skin: prototypeSkin() })).toContainEqual(issue);
    expect(questConfigSchema.safeParse(makeConfig([{ id: "a", type: "scoreboard", objective: " ", amount: 1 }])).success).toBe(false);
  });

  it("accepts command, loot_table (3 path forms), and random rewards, and normalizes on export", () => {
    const raw = makeConfig([
      { id: "r1", type: "command", command: "  /effect @s speed 30 1  ", textKey: "tzgq.campaign.main.r1" },
      { id: "r2", type: "loot_table", table: "loot_tables/chests/simple_dungeon.json" },
      { id: "r3", type: "loot_table", table: "chests/desert_pyramid" },
      { id: "r4", type: "loot_table", table: "chests/abandoned_mineshaft.json" },
      {
        id: "r5",
        type: "random",
        pool: [
          { reward: { type: "item", itemId: "minecraft:diamond", count: 2 }, weight: 1 },
          { reward: { type: "loot_table", table: "loot_tables/chests/simple_dungeon" }, weight: 3 },
        ],
      },
    ]);
    const parsed = questConfigSchema.parse(raw);
    const canon = canonicalize(parsed) as any;
    const exported = canon.campaigns[0].quests[0].rewards;
    expect(exported[0].command).toBe("effect @s speed 30 1");
    expect(exported[1].table).toBe("chests/simple_dungeon");
    expect(exported[2].table).toBe("chests/desert_pyramid");
    expect(exported[3].table).toBe("chests/abandoned_mineshaft");
    expect(exported[4].pool[1].reward.table).toBe("chests/simple_dungeon");
  });

  it("rejects invalid command, loot_table, and random rewards (missing textKey, >512 chars, bad path, >8 pool, nested random)", () => {
    // Missing textKey on command
    expect(questConfigSchema.safeParse(makeConfig([
      { id: "r1", type: "command", command: "say hi" },
    ])).success).toBe(false);
    // Empty command
    expect(questConfigSchema.safeParse(makeConfig([
      { id: "r1", type: "command", command: "  /  ", textKey: "tzgq.campaign.main.r1" },
    ])).success).toBe(false);
    // >512 chars
    expect(questConfigSchema.safeParse(makeConfig([
      { id: "r1", type: "command", command: "a".repeat(513), textKey: "tzgq.campaign.main.r1" },
    ])).success).toBe(false);
    // Control char
    expect(questConfigSchema.safeParse(makeConfig([
      { id: "r1", type: "command", command: "say\nhi", textKey: "tzgq.campaign.main.r1" },
    ])).success).toBe(false);
    // Invalid loot_table path
    expect(questConfigSchema.safeParse(makeConfig([
      { id: "r1", type: "loot_table", table: "../escape" },
    ])).success).toBe(false);
    expect(questConfigSchema.safeParse(makeConfig([
      { id: "r1", type: "loot_table", table: 'chests/"bad"' },
    ])).success).toBe(false);
    // Empty or >8 pool
    expect(questConfigSchema.safeParse(makeConfig([
      { id: "r1", type: "random", pool: [] },
    ])).success).toBe(false);
    expect(questConfigSchema.safeParse(makeConfig([
      {
        id: "r1", type: "random",
        pool: Array.from({ length: 9 }, () => ({ reward: { type: "xp", amount: 1, unit: "points" }, weight: 1 })),
      },
    ])).success).toBe(false);
    // Nested random rejected
    expect(questConfigSchema.safeParse(makeConfig([
      {
        id: "r1", type: "random",
        pool: [{ reward: { type: "random", pool: [] }, weight: 1 }],
      },
    ])).success).toBe(false);

    // validate() emits warning for command reward
    const parsed = questConfigSchema.parse(makeConfig([
      { id: "r1", type: "command", command: "effect @s speed 30 1", textKey: "tzgq.campaign.main.r1" },
    ]));
    const issues = validate(parsed, {
      lang: {
        en_US: {
          "tzgq.campaign.main.title": "M", "tzgq.campaign.main.ch1": "C",
          "tzgq.campaign.main.q1": "Q", "tzgq.campaign.main.q1_desc": "D",
          "tzgq.campaign.main.r1": "Speed boost",
        },
        zh_CN: {
          "tzgq.campaign.main.title": "M", "tzgq.campaign.main.ch1": "C",
          "tzgq.campaign.main.q1": "Q", "tzgq.campaign.main.q1_desc": "D",
          "tzgq.campaign.main.r1": "速度加成",
        },
      },
      skin: prototypeSkin(),
    });
    expect(issues.some(i => i.severity === "warning" && i.code === "reward.command")).toBe(true);
  });

  it("renders random '?' badge, hides count on command/loot_table, and formats pool detailLanguage keys", () => {
    const parsed = questConfigSchema.parse(makeConfig([
      { id: "r0", type: "command", command: "effect @s speed 30 1", textKey: "tzgq.campaign.main.r0" },
      { id: "r1", type: "loot_table", table: "loot_tables/chests/simple_dungeon.json" },
      {
        id: "r2", type: "random",
        pool: [
          { reward: { type: "item", itemId: "minecraft:diamond", count: 3 }, weight: 1 },
          { reward: { type: "xp", amount: 5, unit: "levels" }, weight: 2 },
        ],
      },
    ]));
    const quest = parsed.campaigns[0].quests[0];
    const lang = detailLanguage([{ id: quest.id, quest }], {
      en_US: {
        "tzgq.campaign.main.r0": "Speed Boost",
        "tzgq.ui.loot_table": "Loot table: %1",
        "tzgq.ui.random_reward": "Random reward (1 of %1)",
        "tzgq.ui.item": "Reward %2 x %1",
        "tzgq.ui.levels": "Reward %2 XP levels",
      },
      zh_CN: {
        "tzgq.campaign.main.r0": "速度加成",
        "tzgq.ui.loot_table": "战利品表：%1",
        "tzgq.ui.random_reward": "随机奖励（%1 选 1）",
        "tzgq.ui.item": "奖励 %2 个 %1",
        "tzgq.ui.levels": "奖励 %2 级经验",
      },
    });
    expect(lang.zh_CN["tzgq.detail.q1.reward.0"]).toBe("速度加成");
    expect(lang.zh_CN["tzgq.detail.q1.reward.1"]).toBe("战利品表：地牢箱子");
    expect(lang.zh_CN["tzgq.detail.q1.reward.2"]).toBe("随机奖励（2 选 1）");
    expect(lang.zh_CN["tzgq.detail.q1.reward.2.pool.0"]).toContain("3");
    expect(lang.zh_CN["tzgq.detail.q1.reward.2.pool.1"]).toBe("奖励 5 级经验");

    const ui = questDetailUi(quest, quest.id, 10, lang);
    const body = ui.controls!.find(c => "body" in c)!.body;
    const controls = new Map<string, any>();
    for (const entry of body.controls!) for (const [k, v] of Object.entries(entry)) controls.set(k, v);
    expect(controls.has("reward_count_0")).toBe(false);
    expect(controls.has("reward_count_1")).toBe(false);
    expect(controls.get("reward_count_2")?.text).toBe("?");
    expect(controls.get("reward_icon_0")?.texture).toBe("textures/blocks/command_block_front_mipmap");
    expect(controls.get("reward_icon_1")?.texture).toBe("textures/blocks/chest_front");
    expect(controls.get("reward_icon_2")?.texture).toBe("textures/ui/random_dice");
  });
});

class MockItemStack {
  maxAmount = 64;
  constructor(public typeId: string, public amount = 1) {}
  clone() { return new MockItemStack(this.typeId, this.amount); }
  isStackableWith(other: MockItemStack) { return this.typeId === other.typeId; }
}

function createRewardRuntimeHarness(questSpec: {
  id?: string;
  autoClaim?: boolean;
  repeatable?: { cooldownSec: number };
  rewards: Record<string, unknown>[];
}, opts: { containerSize?: number; prefillSlots?: number; onCreate?: (id: string) => void; addScore?: (...args: unknown[]) => void } = {}) {
  const playerProps = new Map<string, string>();
  const worldProps = new Map<string, string>();
  const world = {
    getDynamicProperty: vi.fn((k: string) => worldProps.get(k)),
    setDynamicProperty: vi.fn((k: string, v?: string) => { if (v === undefined) worldProps.delete(k); else worldProps.set(k, v); }),
  };

  const size = opts.containerSize ?? 4;
  const slots: (MockItemStack | undefined)[] = Array.from({ length: size }, (_, i) =>
    i < (opts.prefillSlots ?? 0) ? new MockItemStack("minecraft:stone", 64) : undefined);
  const container = {
    size,
    getItem: (i: number) => slots[i],
    setItem: (i: number, item?: MockItemStack) => { slots[i] = item; },
  };
  const spawned: Array<{ item: MockItemStack; pos: { x: number; y: number; z: number } }> = [];
  const commands: string[] = [];
  const messages: unknown[] = [];
  const tags = new Set<string>();
  const player = {
    id: "p1",
    isValid: true,
    typeId: "minecraft:player",
    location: { x: 10.25, y: 64.5, z: -5.75 },
    dimension: {
      spawnItem: vi.fn((item: MockItemStack, pos: { x: number; y: number; z: number }) => { spawned.push({ item, pos }); }),
      runCommand: vi.fn((cmd: string) => { commands.push(cmd); }),
    },
    tags,
    getComponent: (id: string) => id === "minecraft:inventory" ? { container } : undefined,
    addExperience: vi.fn(),
    addLevels: vi.fn(),
    addTag: vi.fn((tag: string) => { tags.add(tag); return true; }),
    removeTag: vi.fn((tag: string) => tags.delete(tag)),
    runCommand: vi.fn((cmd: string) => { commands.push(cmd); }),
    sendMessage: vi.fn((msg: unknown) => { messages.push(msg); }),
    getDynamicProperty: vi.fn((k: string) => playerProps.get(k)),
    setDynamicProperty: vi.fn((k: string, v?: string) => { if (v === undefined) playerProps.delete(k); else playerProps.set(k, v); }),
  };

  const quest = {
    id: questSpec.id ?? "q1",
    deps: [],
    conditions: [{ id: "c1", type: "checkmark" }],
    rewards: questSpec.rewards,
    autoClaim: questSpec.autoClaim,
    repeatable: questSpec.repeatable,
  };
  const campaign = {
    id: "main",
    progressMode: "solo",
    quests: [quest],
    questsById: new Map([[quest.id, quest]]),
    chapters: [],
  };
  const scope = { owner: player, id: player.id, parts: ["solo", campaign.id] };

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
    addScore: opts.addScore,
    ItemStack: class extends MockItemStack {
      constructor(id: string) {
        super(id);
        opts.onCreate?.(id);
      }
    },
    inventory: () => container,
    transact: store.transact,
  });

  // Mark quest complete by default.
  const snapshot = store.createProgressSnapshot(scope, campaign);
  store.transact(scope, campaign, quest, (record: any, save: () => void) => {
    record.complete = true;
    save();
  }, snapshot);

  return {
    player, quest, campaign, scope, store, rewardsMod, snapshot,
    slots, spawned, commands, messages,
    record: () => store.recordFor(scope, quest),
  };
}

describe("rewards-v2 runtime", () => {
  it("adds scoreboard points once through direct, choice and random claims, and keeps a failed grant pending", () => {
    const points = (objective: string, amount: number) => ({ type: "scoreboard", objective, amount });
    const addScore = vi.fn();
    const h = createRewardRuntimeHarness({ rewards: [
      { id: "direct", ...points("coins", 5) },
      { id: "choice", type: "choice", options: [points("coins", 2), points("karma", -3)] },
      { id: "draw", type: "random", pool: [{ reward: points("luck", 1), weight: 1 }] },
      { id: "broken", ...points("bad", 1) },
    ] }, { addScore });
    const args = [h.player, h.campaign, h.scope, h.quest] as const;
    const [direct, choice, draw, broken] = h.quest.rewards;
    expect(h.rewardsMod.claim(...args, direct, h.snapshot)).toBe("success");
    expect(h.rewardsMod.claim(...args, direct, h.snapshot)).toBe("claimed");
    expect(h.rewardsMod.claimChoice(...args, choice, 1, h.snapshot)).toBe("success");
    expect(h.rewardsMod.claim(...args, draw, h.snapshot)).toBe("success");
    expect(addScore.mock.calls.map(call => call.slice(1))).toEqual([["coins", 5], ["karma", -3], ["luck", 1]]);
    addScore.mockImplementationOnce(() => { throw new Error("no scoreboard"); });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(h.rewardsMod.claim(...args, broken, h.snapshot)).toBe("pending");
    warn.mockRestore();
    expect(h.rewardsMod.claim(...args, broken, h.snapshot)).toBe("pending");
    expect(addScore).toHaveBeenCalledTimes(4);
  });

  it("creates a missing objective, starts from 0 and clamps scores", () => {
    const objectives = new Map<string, Map<unknown, number>>();
    const wrap = (name: string) => {
      const scores = objectives.get(name);
      return scores && { getScore: (player: unknown) => scores.get(player), setScore: (player: unknown, value: number) => scores.set(player, value) };
    };
    const world = { afterEvents: { playerLeave: { subscribe() {} } }, scoreboard: { getObjective: wrap, addObjective: (name: string) => { objectives.set(name, new Map()); return wrap(name); } } };
    const { addScore } = loadRuntime<{ addScore: (player: unknown, name: string, points: number) => void }>(
      "bounty/index.js", ["addScore"], { world, bountyDefinition: undefined, campaigns: new Map() });
    const player = {};
    addScore(player, "coins", 5);
    addScore(player, "coins", -8);
    expect(objectives.get("coins")!.get(player)).toBe(-3);
    addScore(player, "coins", 2147483647);
    addScore(player, "coins", 2147483647);
    expect(objectives.get("coins")!.get(player)).toBe(2147483647);
  });

  it("rolls ranged quantities once, including both endpoints, across the three claim paths", () => {
    const h = createRewardRuntimeHarness({ rewards: [
      { id: "direct", type: "item", itemId: "minecraft:apple", count: "2-6" },
      { id: "choice", type: "choice", options: [
        { type: "item", itemId: "minecraft:bread", count: "2-6" },
        { type: "item", itemId: "minecraft:carrot", count: 3 },
      ] },
      { id: "draw", type: "random", pool: [
        { reward: { type: "item", itemId: "minecraft:diamond", count: "2-6" }, weight: 1 },
        { reward: { type: "item", itemId: "minecraft:emerald", count: "2-6" }, weight: 3 },
      ] },
    ] }, { containerSize: 2 });
    const rand = vi.spyOn(Math, "random")
      .mockReturnValueOnce(0).mockReturnValueOnce(0.999999).mockReturnValueOnce(0.5).mockReturnValueOnce(0.4);
    try {
      const args = [h.player, h.campaign, h.scope, h.quest] as const;
      expect(h.rewardsMod.claim(...args, h.quest.rewards[0], h.snapshot)).toBe("success");
      expect(h.rewardsMod.claimChoice(...args, h.quest.rewards[1], 0, h.snapshot)).toBe("success");
      expect(h.rewardsMod.claim(...args, h.quest.rewards[2], h.snapshot)).toBe("success");
      expect(h.slots).toMatchObject([{ typeId: "minecraft:apple", amount: 2 }, { typeId: "minecraft:bread", amount: 6 }]);
      expect(h.spawned).toMatchObject([{ item: { typeId: "minecraft:emerald", amount: 4 } }]);
      expect(h.messages).toContainEqual({
        translate: "tzgq.ui.reward_got",
        with: { rawtext: [{ translate: "tzgq.detail.q1.reward.1.option.0.received", with: ["6"] }] },
      });
      expect(h.messages).toContainEqual({
        translate: "tzgq.ui.reward_got",
        with: { rawtext: [{ translate: "tzgq.detail.q1.reward.2.pool.1.received", with: ["4"] }] },
      });
      expect(h.rewardsMod.claim(...args, h.quest.rewards[0], h.snapshot)).toBe("claimed");
      expect(h.rewardsMod.claimChoice(...args, h.quest.rewards[1], 1, h.snapshot)).toBe("claimed");
      expect(h.rewardsMod.claim(...args, h.quest.rewards[2], h.snapshot)).toBe("claimed");
      expect(rand).toHaveBeenCalledTimes(4);
    } finally {
      rand.mockRestore();
    }
  });

  it("drops overflowing item stacks at player feet (y+0.5) with notification and never returns 'full'", () => {
    // 4-slot inventory with 3 slots filled -> 1 empty slot; reward is 192 dirt (3 stacks of 64).
    const h = createRewardRuntimeHarness({
      rewards: [{ id: "r1", type: "item", itemId: "minecraft:dirt", count: 192 }],
    }, { containerSize: 4, prefillSlots: 3 });

    const res = h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[0], h.snapshot);
    expect(res).toBe("success");
    expect(h.slots[3]?.typeId).toBe("minecraft:dirt");
    expect(h.slots[3]?.amount).toBe(64);
    expect(h.spawned).toHaveLength(2);
    expect(h.spawned[0].item.amount).toBe(64);
    expect(h.spawned[1].item.amount).toBe(64);
    expect(h.spawned[0].pos).toEqual({ x: 10.25, y: 65, z: -5.75 });
    expect(h.messages).toContainEqual({ translate: "tzgq.ui.overflow_dropped", with: ["128"] });
    expect(h.record().rewards.r1.state).toBe("claimed");
  });

  it("does not retry pending item or random rewards and renders |pending| without a claim button in detailSlots", () => {
    const h = createRewardRuntimeHarness({
      rewards: [
        { id: "r_item", type: "item", itemId: "minecraft:diamond", count: 2 },
        {
          id: "r_rand",
          type: "random",
          pool: [
            { reward: { type: "xp", amount: 10, unit: "points" }, weight: 1 },
            { reward: { type: "xp", amount: 2, unit: "levels" }, weight: 1 },
          ],
        },
      ],
    }, { containerSize: 2, prefillSlots: 0 });
    const detailMod = loadRuntime<{
      detailSlots: (...args: unknown[]) => Array<{ text?: string; action?: unknown } | undefined>;
    }>("ui/chestDetail.js", ["detailSlots"], {});

    // Pre-existing pending item reward (e.g. previous grant threw mid-flight).
    h.store.transact(h.scope, h.campaign, h.quest, (rec: any, save: () => void) => {
      rec.rewards.r_item = { state: "pending", player: "p1", at: Date.now() - 5000 };
      save();
    }, h.snapshot);

    // Random reward whose first grant throws leaves { state: "pending", pick: 1 }.
    const rand = vi.spyOn(Math, "random").mockReturnValue(0.75);
    h.player.addLevels.mockImplementationOnce(() => { throw new Error("transient xp error"); });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const firstRand = h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[1], h.snapshot);
    warn.mockRestore();
    rand.mockRestore();
    expect(firstRand).toBe("pending");
    expect(h.record().rewards.r_rand).toMatchObject({ state: "pending", pick: 1 });
    expect(h.player.addLevels).toHaveBeenCalledTimes(1);

    // Re-claiming pending item or pending random returns "pending" and never calls grant functions again.
    expect(h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[0], h.snapshot)).toBe("pending");
    expect(h.slots[0]).toBeUndefined();
    expect(h.player.dimension.spawnItem).not.toHaveBeenCalled();

    expect(h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[1], h.snapshot)).toBe("pending");
    expect(h.player.addLevels).toHaveBeenCalledTimes(1);
    expect(h.player.addExperience).not.toHaveBeenCalled();
    expect(h.player.sendMessage).not.toHaveBeenCalled();

    // Detail slots show |pending| with no claim button for both rewards; the random one can still open
    // its lottery panel to look, but the panel offers no spin (docs/spec/lottery.md).
    const slots = detailMod.detailSlots(h.quest, h.record(), "complete");
    expect(slots[11]).toEqual({ text: "|pending|" });
    expect(slots[12]).toEqual({ text: "|pending|" });
    const randomIndex = h.quest.rewards.findIndex(entry => entry.type === "random");
    const otherIndex = 1 - randomIndex;
    expect(slots[23 + randomIndex]?.action).toMatchObject({ kind: "lottery_open" });
    expect(slots[23 + otherIndex]).toBeUndefined();
    const panel = detailMod.detailSlots(h.quest, h.record(), "complete", undefined, undefined, 0, undefined, undefined, undefined,
      { rewardIndex: randomIndex, position: 0, phase: "idle" });
    expect(panel[4]?.text).toContain("|lot_view|");
    expect(panel[29]).toBeUndefined();
    expect(panel[30]?.action).toMatchObject({ kind: "lottery_back" });
    expect(h.store.stateFor(h.scope, h.campaign, h.quest, undefined, h.snapshot)).toBe("complete");
  });

  it("writes claimed BEFORE running command and loot_table (using loot spawn), and does not rollback on command failure", () => {
    const h = createRewardRuntimeHarness({
      rewards: [
        { id: "r_cmd", type: "command", command: "effect @s speed 30 1", textKey: "t.cmd" },
        { id: "r_loot", type: "loot_table", table: "chests/simple_dungeon" },
      ],
    });

    let stateDuringCommand: string | undefined;
    let tagCountDuringCommand = 0;
    h.player.dimension.runCommand.mockImplementationOnce((cmd: string) => {
      stateDuringCommand = h.record().rewards.r_cmd?.state;
      tagCountDuringCommand = h.player.tags.size;
      h.commands.push(cmd);
      throw new Error("simulated command failure");
    });

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res1 = h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[0], h.snapshot);
    warn.mockRestore();
    expect(res1).toBe("success");
    expect(stateDuringCommand).toBe("claimed");
    expect(tagCountDuringCommand).toBe(1);
    // Temporary tag must be removed in finally even when command throws.
    expect(h.player.tags.size).toBe(0);
    expect(h.player.runCommand).not.toHaveBeenCalled();
    expect(h.record().rewards.r_cmd.state).toBe("claimed");
    // Re-claiming does not re-run command.
    expect(h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[0], h.snapshot)).toBe("claimed");
    expect(h.commands).toHaveLength(1);
    expect(h.commands[0]).toMatch(/^execute as @a\[tag=tzgq_cmd_[a-z0-9]+\] at @s run effect @s speed 30 1$/);

    // loot_table uses dimension.runCommand with decimal player coordinates (NOT player.runCommand).
    const res2 = h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[1], h.snapshot);
    expect(res2).toBe("success");
    expect(h.player.runCommand).not.toHaveBeenCalled();
    expect(h.commands[1]).toBe('loot spawn 10.25 64.5 -5.75 loot "chests/simple_dungeon"');
    expect(h.record().rewards.r_loot.state).toBe("claimed");
  });

  it("claims random reward with weighted pick, sends reward_got notification, and re-rolls on new repeatable cycle", () => {
    const h = createRewardRuntimeHarness({
      repeatable: { cooldownSec: 1 },
      rewards: [{
        id: "r_rand",
        type: "random",
        pool: [
          { reward: { type: "xp", amount: 10, unit: "points" }, weight: 1 },
          { reward: { type: "xp", amount: 2, unit: "levels" }, weight: 1 },
        ],
      }],
    });

    const rand = vi.spyOn(Math, "random").mockReturnValue(0.75);
    const first = h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[0], h.snapshot);
    expect(first).toBe("success");
    expect(h.player.addLevels).toHaveBeenCalledWith(2);
    expect(h.player.addExperience).not.toHaveBeenCalled();
    expect(h.record().rewards.r_rand).toMatchObject({ state: "claimed", pick: 1 });
    expect(h.messages).toContainEqual({
      translate: "tzgq.ui.reward_got",
      with: { rawtext: [{ translate: "tzgq.detail.q1.reward.0.pool.1" }] },
    });

    // Next repeatable cycle after cooldown resets rewards and allows rolling pick = 0.
    rand.mockReturnValue(0.0);
    h.store.rollRepeatable(h.scope, h.campaign, h.quest, h.snapshot, Date.now() + 5000);
    h.store.transact(h.scope, h.campaign, h.quest, (rec: any, save: () => void) => { rec.complete = true; save(); }, h.snapshot);
    const nextCycle = h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, h.quest.rewards[0], h.snapshot);
    expect(nextCycle).toBe("success");
    expect(h.record().rewards.r_rand).toMatchObject({ state: "claimed", pick: 0 });
    expect(h.player.addExperience).toHaveBeenCalledWith(10);
    rand.mockRestore();
  });

  it("autoClaim grants command, loot_table, random, and overflowing item rewards together", () => {
    const h = createRewardRuntimeHarness({
      autoClaim: true,
      rewards: [
        { id: "r1", type: "command", command: "effect @s speed 30 1", textKey: "t.cmd" },
        { id: "r2", type: "loot_table", table: "chests/simple_dungeon" },
        { id: "r3", type: "random", pool: [{ reward: { type: "xp", amount: 5, unit: "points" }, weight: 1 }] },
        { id: "r4", type: "item", itemId: "minecraft:dirt", count: 128 },
      ],
    }, { containerSize: 1, prefillSlots: 1 });

    const count = h.rewardsMod.autoClaim(h.player, h.campaign, h.scope, h.quest, h.snapshot);
    expect(count).toBe(4);
    expect(h.player.runCommand).not.toHaveBeenCalled();
    expect(h.player.tags.size).toBe(0);
    expect(h.commands).toHaveLength(2);
    expect(h.commands[0]).toMatch(/^execute as @a\[tag=tzgq_cmd_[a-z0-9]+\] at @s run effect @s speed 30 1$/);
    expect(h.commands[1]).toBe('loot spawn 10.25 64.5 -5.75 loot "chests/simple_dungeon"');
    expect(h.player.addExperience).toHaveBeenCalledWith(5);
    expect(h.spawned).toHaveLength(2);
  });
});

describe("bundle grants", () => {
  const kit = {
    type: "bundle", textKey: "kit.name",
    items: [{ itemId: "minecraft:apple", count: "2-5" }, { itemId: "minecraft:bread", count: "2-5" }],
  };
  const xp = { type: "xp", unit: "points", amount: 2 };
  const choice = { id: "kit", type: "choice", options: [xp, kit] };
  const random = { id: "draw", type: "random", pool: [{ weight: 1, reward: xp }, { weight: 1, reward: kit }] };

  it("saves the choice before delivery, rolls each range separately and sends only the bundle name", () => {
    const receipts: unknown[] = [];
    const h = createRewardRuntimeHarness({ rewards: [choice] }, {
      onCreate: () => receipts.push(h.record().rewards.kit),
    });
    const roll = vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.999);
    try {
      const pick = () => h.rewardsMod.claimChoice(h.player, h.campaign, h.scope, h.quest, choice, 1, h.snapshot);
      expect(pick()).toBe("success");
      expect(pick()).toBe("claimed");
      expect(receipts).toMatchObject([{ state: "pending", choice: 1 }, { state: "pending", choice: 1 }]);
      expect(h.record().rewards.kit).toMatchObject({ state: "claimed", choice: 1 });
      expect(roll).toHaveBeenCalledTimes(2);
      expect(h.slots.slice(0, 2)).toMatchObject([
        { typeId: "minecraft:apple", amount: 2 }, { typeId: "minecraft:bread", amount: 5 },
      ]);
      expect(h.messages).toEqual([{
        translate: "tzgq.ui.reward_got", with: { rawtext: [{ translate: "tzgq.detail.q1.reward.0.option.1" }] },
      }]);
    } finally {
      roll.mockRestore();
    }
  });

  it("persists a single pool pick, drops overflow in order and reports the combined amount once", () => {
    const h = createRewardRuntimeHarness({ rewards: [random] }, { containerSize: 1, prefillSlots: 1 });
    const roll = vi.spyOn(Math, "random").mockReturnValueOnce(0.9).mockReturnValueOnce(0.5).mockReturnValueOnce(0);
    try {
      const claim = () => h.rewardsMod.claim(h.player, h.campaign, h.scope, h.quest, random, h.snapshot);
      expect(claim()).toBe("success");
      expect(claim()).toBe("claimed");
      expect(roll).toHaveBeenCalledTimes(3);
      expect(h.record().rewards.draw).toMatchObject({ state: "claimed", pick: 1 });
      expect(h.spawned).toMatchObject([
        { item: { typeId: "minecraft:apple", amount: 4 } }, { item: { typeId: "minecraft:bread", amount: 2 } },
      ]);
      expect(h.messages).toEqual([
        { translate: "tzgq.ui.overflow_dropped", with: ["6"] },
        { translate: "tzgq.ui.reward_got", with: { rawtext: [{ translate: "tzgq.detail.q1.reward.0.pool.1" }] } },
      ]);
    } finally {
      roll.mockRestore();
    }
  });

  it("logs and skips only the unavailable item, then continues with the rest", () => {
    const reward = { ...choice, options: [xp, { ...kit, items: [
      { itemId: "minecraft:apple", count: 1 }, { itemId: "absent:gear", count: 1 }, { itemId: "minecraft:bread", count: 3 },
    ] }] };
    const h = createRewardRuntimeHarness({ rewards: [reward] }, {
      onCreate: id => { if (id === "absent:gear") throw Error("unknown type"); },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(h.rewardsMod.claimChoice(h.player, h.campaign, h.scope, h.quest, reward, 1, h.snapshot)).toBe("success");
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("absent:gear"));
      expect(h.slots.slice(0, 2)).toMatchObject([
        { typeId: "minecraft:apple", amount: 1 }, { typeId: "minecraft:bread", amount: 3 },
      ]);
      expect(h.messages).toHaveLength(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("leaves a partial grant pending on spawn failure and does not repeat delivery", () => {
    const h = createRewardRuntimeHarness({ rewards: [choice] }, { containerSize: 1 });
    h.player.dimension.spawnItem.mockImplementationOnce(() => { throw Error("unloaded"); });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const pick = () => h.rewardsMod.claimChoice(h.player, h.campaign, h.scope, h.quest, choice, 1, h.snapshot);
      expect(pick()).toBe("pending");
      const amount = h.slots[0]?.amount;
      expect(amount).toBeGreaterThan(0);
      expect(pick()).toBe("pending");
      expect(h.slots[0]?.amount).toBe(amount);
      expect(h.player.dimension.spawnItem).toHaveBeenCalledTimes(1);
      expect(h.messages).toHaveLength(0);
    } finally {
      warn.mockRestore();
    }
  });
});
