import { describe, expect, it } from "vitest";
import { detailLanguage, questDetailUi } from "../../src/export/detailUi";
import { RARITY_CODES } from "../../src/export/lottery";
import { parseConfig, type Quest } from "../../src/schema/quest";
import type { UiControl } from "../../src/export/jsonUi";
import { context } from "../helpers";

// docs/spec/ftb-parity.md §5: reward names in rarity colours, choice rewards list their options on hover.
function find(root: UiControl, name: string): UiControl | undefined {
  for (const group of root.controls ?? []) for (const [key, control] of Object.entries(group)) {
    if (key === name) return control;
    const found = find(control, name);
    if (found) return found;
  }
  return undefined;
}

const quest = {
  id: "q1", chapterId: "ch1", pageId: "p1", x: 40, y: 40, titleKey: "t.q1", descriptionKey: "t.q1_desc", icon: "book", deps: [],
  conditions: [{ id: "c1", type: "checkmark" }],
  rewards: [
    { id: "r0", type: "item", itemId: "minecraft:diamond", count: 1, rarity: "rare" },
    { id: "r1", type: "choice", options: [
      { type: "item", itemId: "minecraft:iron_ingot", count: 2 },
      { type: "item", itemId: "minecraft:netherite_ingot", count: 1, rarity: "legend" },
    ] },
    { id: "r2", type: "random", animation: false, pool: [
      { reward: { type: "item", itemId: "minecraft:apple", count: 1, rarity: "epic" }, weight: 1 },
      { reward: { type: "xp", amount: 5, unit: "points" }, weight: 1 },
    ] },
  ],
} as unknown as Quest;

describe("reward rarity colours", () => {
  it("accepts a rarity on top-level leaf rewards", () => {
    const config = parseConfig({
      schemaVersion: 2,
      campaigns: [{ id: "c", titleKey: "t.c", progressMode: "solo",
        chapters: [{ id: "ch1", titleKey: "t.ch", icon: "book", order: 1, pages: [{ id: "p1", width: 220, height: 220 }] }],
        quests: [quest] }],
    });
    expect(config.campaigns[0].quests[0].rewards[0]).toMatchObject({ rarity: "rare" });
  });

  it("colours only the keyword in the generated text and lists choice options", () => {
    const ui = questDetailUi(quest, "q1", 10, context().lang);
    const highlight = find(find(ui, "reward_target_1")!, "highlight")!;
    const choice = Object.assign({}, ...find(highlight, "body_text")!.controls!) as Record<string, UiControl>;
    const random = find(find(ui, "reward_target_2")!, "highlight")!;
    for (const tooltip of [highlight, random]) {
      const content = find(tooltip, "body_text")!;
      const width = Number(content.size?.[0]);
      expect(width).toBeGreaterThan(0);
      expect(content.size?.[1]).toBe("100%c");
      expect(find(tooltip, "background")?.size).toEqual([width + 8, "100%sm + 8px"]);
      for (const group of content.controls!) for (const row of Object.values(group)) {
        expect(row.size).toEqual(["100%", "default"]);
        expect(row.max_size).toBeUndefined();
      }
    }
    expect(choice.line_0).toMatchObject({ type: "label", localize: true, text: "tzgq.detail.q1.reward.1.option.0.line" });
    expect(choice.line_1.text).toBe("tzgq.detail.q1.reward.1.option.1.line");
    expect(choice.name.color).toBeUndefined();
    expect(choice.line_1.color).toBeUndefined();

    const base = context().lang;
    const zh = { ...base.zh_CN, "tzgq.ui.item": "奖励 %2 个§e%1§r", "tzgq.ui.points": "奖励 %2 点经验" };
    const lang = detailLanguage([{ id: "q1", quest }], { ...base, zh_CN: zh }).zh_CN;
    const diamond = lang["tzgq.detail.q1.reward.0"];
    // Rare: the item name follows the template's §e with §b, so only the keyword is aqua.
    expect(diamond).toMatch(/^奖励 1 个§e§b.+§r§r$/);
    expect(lang["tzgq.detail.q1.reward.1.option.0"]).toMatch(/^奖励 2 个§e[^§]+§r$/);
    expect(lang["tzgq.detail.q1.reward.1.option.1"]).toContain(RARITY_CODES.legend);
    expect(lang["tzgq.detail.q1.reward.1.option.1.line"]).toBe(`- ${lang["tzgq.detail.q1.reward.1.option.1"]}`);
    expect(lang["tzgq.detail.q1.reward.2.pool.0"]).toContain(RARITY_CODES.epic);
    expect(lang["tzgq.detail.q1.reward.2.pool.1"]).toBe("奖励 5 点经验");
  });

  it("colours the XP amount and the whole text of an author's own wording", () => {
    const own = { ...quest, rewards: [
      { id: "x", type: "xp", amount: 7, unit: "levels", rarity: "epic" },
      { id: "c", type: "command", command: "say hi", textKey: "t.cmd", rarity: "legend" },
    ] } as unknown as Quest;
    const base = context().lang;
    const lang = detailLanguage([{ id: "q1", quest: own }], { ...base, zh_CN: { ...base.zh_CN, "tzgq.ui.levels": "奖励 %2 级经验", "t.cmd": "神秘礼物" } }).zh_CN;
    expect(lang["tzgq.detail.q1.reward.0"]).toBe("奖励 §d7§r 级经验");
    expect(lang["tzgq.detail.q1.reward.1"]).toBe("§6神秘礼物§r");
  });
});
