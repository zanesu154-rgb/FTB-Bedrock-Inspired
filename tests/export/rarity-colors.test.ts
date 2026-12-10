import { describe, expect, it } from "vitest";
import { detailLanguage, questDetailUi } from "../../src/export/detailUi";
import { RARITY_COLORS } from "../../src/export/lottery";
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

  it("colours reward names and lists choice options with their own colours", () => {
    const ui = questDetailUi(quest, "q1", 10, context().lang);
    const tooltipRows = (target: string) => {
      const highlight = find(find(ui, target)!, "highlight")!;
      return Object.assign({}, ...find(highlight, "body_text")!.controls!) as Record<string, UiControl>;
    };
    expect(tooltipRows("reward_target_0").name.color).toEqual(RARITY_COLORS.rare);
    const choice = tooltipRows("reward_target_1");
    expect(choice.name.color).toBeUndefined();
    expect(choice.line_0).toMatchObject({ type: "label", localize: true, text: "tzgq.detail.q1.reward.1.option.0.line" });
    expect(choice.line_0.color).toBeUndefined();
    expect(choice.line_1.color).toEqual(RARITY_COLORS.legend);
    // The options in the choice panel carry their colour too.
    expect(tooltipRows("option_target_1").name.color).toEqual(RARITY_COLORS.legend);
    expect(tooltipRows("reward_target_2").name.color).toBeUndefined();

    const base = context().lang;
    const lang = detailLanguage([{ id: "q1", quest }], { ...base, zh_CN: { ...base.zh_CN, "tzgq.ui.item": "奖励 %2 个§e%1§r" } });
    // Template colour codes would override the rarity colour, so coloured names drop them; plain ones keep them.
    expect(lang.zh_CN["tzgq.detail.q1.reward.1.option.1"]).not.toContain("§");
    expect(lang.zh_CN["tzgq.detail.q1.reward.1.option.0"]).toContain("§e");
    expect(lang.zh_CN["tzgq.detail.q1.reward.1.option.1.line"]).toBe(`- ${lang.zh_CN["tzgq.detail.q1.reward.1.option.1"]}`);
  });

  it("shows a rare lottery win in its colour with a shadow", () => {
    const lotteryQuest = { ...quest, rewards: [{ ...quest.rewards[2], animation: undefined }] } as unknown as Quest;
    const ui = questDetailUi(lotteryQuest, "q1", 10, context().lang, undefined, "btb");
    expect(find(ui, "lottery_text_0")).toMatchObject({ color: RARITY_COLORS.epic, shadow: true });
    expect(find(ui, "lottery_text_1")).toMatchObject({ color: [0.16, 0.16, 0.16] });
  });
});
