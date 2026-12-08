import { describe, expect, it } from "vitest";
import { describeResource } from "../../src/editor/resourceCatalog";
import { edgePolyline } from "../../src/editor/edgeGeometry";
import { detailLanguage, detailName, questDetailUi, tooltipBounds } from "../../src/export/detailUi";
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

describe("PR #57 UI polish batch 1", () => {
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

  it("stops hover edge endpoints at node borders for circle, square, and diamond shapes", () => {
    const shapes = [
      { shape: "normal" as const, skin: "prototype" as const, metric: (dx: number, dy: number) => Math.hypot(dx, dy) },
      { shape: "square" as const, skin: "btb" as const, metric: (dx: number, dy: number) => Math.max(dx, dy) },
      { shape: "diamond" as const, skin: "btb" as const, metric: (dx: number, dy: number) => dx + dy },
    ];
    for (const { shape, skin, metric } of shapes) {
      const from = { id: "a", x: 80, y: 100, shape, frameSize: 32 };
      const to = { id: "b", x: 220, y: 160, shape, frameSize: 32 };
      const edge = { from: "a", to: "b", route: "manual" as const };
      const half = 16;
      const base = edgePolyline([from, to], edge, skin, [], undefined, 6, true);
      const hover = edgePolyline([from, to], edge, skin, [], undefined, 6, false);

      expect(base.length).toBeGreaterThanOrEqual(2);
      expect(hover.length).toBeGreaterThanOrEqual(2);

      const baseStartDist = metric(Math.abs(base[0].x - from.x), Math.abs(base[0].y - from.y));
      const baseEndDist = metric(Math.abs(base.at(-1)!.x - to.x), Math.abs(base.at(-1)!.y - to.y));
      expect(baseStartDist).toBeLessThan(half - 0.5);
      expect(baseEndDist).toBeLessThan(half - 0.5);

      const hoverStartDist = metric(Math.abs(hover[0].x - from.x), Math.abs(hover[0].y - from.y));
      const hoverEndDist = metric(Math.abs(hover.at(-1)!.x - to.x), Math.abs(hover.at(-1)!.y - to.y));
      expect(hoverStartDist).toBeGreaterThanOrEqual(half - 1e-4);
      expect(hoverEndDist).toBeGreaterThanOrEqual(half - 1e-4);
    }
  });

  it("places detail tooltips at top-right by default and flips at right/top edges", () => {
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
      conditions: [{ id: "c0", type: "collect", itemId: "minecraft:oak_log", count: 4 }],
      rewards: [
        { id: "r0", type: "item", itemId: "minecraft:diamond", count: 1 },
        { id: "r1", type: "item", itemId: "minecraft:emerald", count: 1 },
        { id: "r2", type: "item", itemId: "minecraft:gold_ingot", count: 1 },
        { id: "r3", type: "item", itemId: "minecraft:iron_ingot", count: 1 },
      ],
    };
    const lang = detailLanguage([{ id: "c1_p1_tips", quest }], context().lang);
    const ui = questDetailUi(quest, "c1_p1_tips", 10, lang);

    // Default condition tooltip: top-right (bottom_left anchor, offset [22, -2])
    const condTarget = findControl(ui, "condition_target_0")!;
    const condHighlight = findControl(condTarget, "highlight")!;
    const condBg = findControl(condHighlight, "background")!;
    const condBody = findControl(condHighlight, "body_text")!;
    expect(condHighlight.offset).toEqual([22, -2]);
    expect(condBg.anchor_to).toBe("bottom_left");
    expect(condBody.anchor_to).toBe("bottom_left");
    expect(condBody.offset).toEqual([4, -4]);

    // Rightmost reward tooltip: flips left (bottom_right anchor, offset [-2, -2])
    const rightReward = findControl(ui, "reward_target_3")!;
    const rewardHighlight = findControl(rightReward, "highlight")!;
    const rewardBg = findControl(rewardHighlight, "background")!;
    const rewardBody = findControl(rewardHighlight, "body_text")!;
    expect(rewardHighlight.offset).toEqual([-2, -2]);
    expect(rewardBg.anchor_to).toBe("bottom_right");
    expect(rewardBody.offset).toEqual([-4, -4]);

    // Top-right repeatable header tag: flips both left and down (top_right anchor)
    const repeatTip = findControl(ui, "tag_repeatable_tip")!;
    const repeatHighlight = findControl(repeatTip, "highlight")!;
    const repeatBg = findControl(repeatHighlight, "background")!;
    expect(repeatBg.anchor_to).toBe("top_right");
    expect((repeatHighlight.offset as [number, number])[0]).toBe(-2);
    expect((repeatHighlight.offset as [number, number])[1]).toBeGreaterThan(0);

    // Nav arrows: left arrow tooltip top-right, right arrow tooltip top-left
    const navPrevBg = findControl(findControl(ui, "nav_prev")!, "background")!;
    const navNextBg = findControl(findControl(ui, "nav_next")!, "background")!;
    expect(navPrevBg.anchor_to).toBe("bottom_left");
    expect(navNextBg.anchor_to).toBe("bottom_right");

    // Direct tooltipBounds check for top-edge flip-down without horizontal flip
    const topLeft = tooltipBounds(20, 8, ["短提示"]);
    expect(topLeft.flipDown).toBe(true);
    expect(topLeft.flipLeft).toBe(false);
    expect(topLeft.anchor).toBe("top_left");
  });
});
