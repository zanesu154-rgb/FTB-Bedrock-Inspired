import { describe, expect, it } from "vitest";
import { describeResource } from "../../src/editor/resourceCatalog";
import { DEFAULT_TOOLTIP_VIEWPORT, detailLanguage, detailName, navLabels, questDetailUi, tooltipBounds } from "../../src/export/detailUi";
import type { UiControl } from "../../src/export/jsonUi";
import type { Quest } from "../../src/schema/quest";
import { context } from "../helpers";

function findControl(root: UiControl, name: string): UiControl | undefined {
  for (const group of root.controls ?? []) {
    for (const [key, value] of Object.entries(group)) {
      if (key === name) return value;
      const nested = findControl(value, name);
      if (nested) return nested;
    }
  }
  return undefined;
}

describe("UI polish batch 1 & 2", () => {
  it("displays minecraft:zombie_villager_v2 as 僵尸村民 in picker, detailName, and detailLanguage", () => {
    const ctx = context();
    const picker = describeResource("entity", "minecraft:zombie_villager_v2", { lang: ctx.lang, locale: "zh_CN" }, {});
    expect(picker.zh_CN).toBe("僵尸村民");
    expect(picker.en_US).toBe("Zombie Villager");

    expect(detailName("minecraft:zombie_villager_v2", "kill")).toEqual(["Zombie Villager", "僵尸村民"]);
    expect(detailName("minecraft:zombie_villager_v2", "interact_entity")).toEqual(["Zombie Villager", "僵尸村民"]);

    const quest: Quest = {
      id: "cure",
      chapterId: "c1",
      pageId: "p1",
      x: 100,
      y: 100,
      icon: "minecraft:golden_apple",
      titleKey: "q.cure.title",
      descriptionKey: "q.cure.desc",
      deps: [],
      conditions: [{ id: "k1", type: "kill", entityId: "minecraft:zombie_villager_v2", count: 2 }],
      rewards: [],
    };
    const lang = detailLanguage([{ id: "c1_p1_cure", quest }], {
      en_US: { ...ctx.lang.en_US, "tzgq.ui.kill": "Kill %1 (%2)" },
      zh_CN: { ...ctx.lang.zh_CN, "tzgq.ui.kill": "击杀 %1（%2）" },
    });
    expect(lang.zh_CN["tzgq.detail.c1_p1_cure.condition.0"]).toContain("僵尸村民");
    expect(lang.zh_CN["tzgq.detail.c1_p1_cure.condition.0"]).not.toContain("怪人村民");
    expect(lang.en_US["tzgq.detail.c1_p1_cure.condition.0"]).toContain("Zombie Villager");
  });

  it("places detail tooltips at Java FTB top-left (iconRight+2, iconTop-8) and keeps rightmost choice reward unflipped", () => {
    const ctx = context();
    const quest: Quest = {
      id: "tips",
      chapterId: "c1",
      pageId: "p1",
      x: 100,
      y: 100,
      icon: "minecraft:book",
      titleKey: "q.tips.title",
      descriptionKey: "q.tips.desc",
      deps: [],
      repeatable: { cooldownSec: 300 },
      conditions: [{ id: "c0", type: "checkmark" }],
      rewards: [
        { id: "r0", type: "item", itemId: "minecraft:emerald", count: 2 },
        {
          id: "r1",
          type: "choice",
          options: [
            { type: "item", itemId: "minecraft:diamond", count: 1 },
            { type: "item", itemId: "minecraft:gold_ingot", count: 4 },
          ],
        },
      ],
    };
    const lang = detailLanguage([{ id: "c1_p1_tips", quest }], {
      en_US: { ...ctx.lang.en_US, "tzgq.ui.choice_reward": "Choice Reward (%1 options)" },
      zh_CN: { ...ctx.lang.zh_CN, "tzgq.ui.choice_reward": "自选奖励（%1 选 1）" },
    });
    const nav = {
      prev: navLabels("prev", [{ id: "a", titleKey: "t.a" }]),
      next: navLabels("next", [{ id: "b", titleKey: "t.b" }]),
    };
    const ui = questDetailUi(quest, "c1_p1_tips", 10, lang, undefined, "prototype", undefined, undefined, undefined, nav);

    // Condition tooltip: top higher than icon (-8), top-left flush with icon top-right (+22)
    const condTarget = findControl(ui, "condition_target_0")!;
    const condHighlight = findControl(condTarget, "highlight")!;
    const condBg = findControl(condHighlight, "background")!;
    const condBody = findControl(condHighlight, "body_text")!;
    expect(condHighlight.offset).toEqual([22, -8]);
    expect(condHighlight.allow_clipping).toBe(false);
    expect(condBg.anchor_to).toBe("top_left");
    expect(condBody.anchor_to).toBe("top_left");
    expect(condBody.offset).toEqual([4, 4]);

    // Rightmost choice reward: does NOT flip left (stays top_left expanding right-down beyond detail frame)
    const rightReward = findControl(ui, "reward_target_1")!;
    const rewardHighlight = findControl(rightReward, "highlight")!;
    const rewardBg = findControl(rewardHighlight, "background")!;
    const rewardBody = findControl(rewardHighlight, "body_text")!;
    expect(rewardHighlight.offset).toEqual([22, -8]);
    expect(rewardBg.anchor_to).toBe("top_left");
    expect(rewardBody.offset).toEqual([4, 4]);

    // Choice dialog option tooltips follow the same top_left rule
    const choiceDialog = findControl(ui, "choice_dialog_1")!;
    const optHighlight = findControl(findControl(choiceDialog, "option_target_1")!, "highlight")!;
    const optBg = findControl(optHighlight, "background")!;
    expect(optHighlight.offset).toEqual([22, -8]);
    expect(optBg.anchor_to).toBe("top_left");

    // Header tag & nav arrows follow the same rule
    const repeatHighlight = findControl(findControl(ui, "tag_repeatable_tip")!, "highlight")!;
    expect(findControl(repeatHighlight, "background")!.anchor_to).toBe("top_left");
    expect(repeatHighlight.offset).toEqual([14, -8]);

    const navPrevBg = findControl(findControl(ui, "nav_prev")!, "background")!;
    const navNextBg = findControl(findControl(ui, "nav_next")!, "background")!;
    expect(navPrevBg.anchor_to).toBe("top_left");
    expect(navNextBg.anchor_to).toBe("top_right");

    // Outer viewport boundary flipping: flips left near maxX, shifts down near minY
    const flippedLeft = tooltipBounds(DEFAULT_TOOLTIP_VIEWPORT.maxX - 40, 65, ["较长的悬浮提示文本测试"]);
    expect(flippedLeft.flipLeft).toBe(true);
    expect(flippedLeft.anchor).toBe("top_right");
    expect(flippedLeft.offsetX).toBe(-2);

    const shiftedDown = tooltipBounds(20, DEFAULT_TOOLTIP_VIEWPORT.minY + 2, ["顶部提示"]);
    expect(DEFAULT_TOOLTIP_VIEWPORT.minY + 2 + shiftedDown.offsetY).toBeGreaterThanOrEqual(DEFAULT_TOOLTIP_VIEWPORT.minY);
  });
});
