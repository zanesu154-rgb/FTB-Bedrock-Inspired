import { expect, it } from "vitest";
import { DETAIL_SLOTS, detailLanguage, questDetailUi } from "../../src/export/detailUi";
import type { UiControl } from "../../src/export/jsonUi";
import type { LeafReward } from "../../src/schema/quest";
import { parseLang, renderLang } from "../../src/schema/lang";
import { node } from "../helpers";

const kit: Extract<LeafReward, { type: "bundle" }> = {
  type: "bundle", textKey: "sample.kit", rarity: "rare",
  items: [{ itemId: "demo:torch", count: 5 }, { itemId: "demo:apple", count: "2-5" }],
};
const names = {
  "demo:torch": { zh_CN: "火把", en_US: "Torch" },
  "demo:apple": { zh_CN: "苹果", en_US: "Apple" },
};
const lang = { zh_CN: { "sample.kit": "探险礼包" }, en_US: { "sample.kit": "Explorer kit" } };
const choice = "tzgq.detail.q.reward.0.option.0";
const pool = "tzgq.detail.q.reward.1.pool.0";
function book(reward: LeafReward) {
  return node("q", { rewards: [
    { id: "pick", type: "choice", options: [reward, { type: "xp", amount: 2, unit: "levels" }] },
    { id: "roll", type: "random", pool: [{ reward, weight: 1 }] },
    { id: "instant", type: "random", animation: false, pool: [{ reward, weight: 1 }] },
  ] });
}

function controls(root: UiControl) {
  const all: Record<string, UiControl> = {};
  const slots = new Set<number>();
  function visit(control: UiControl) {
    if (typeof control.collection_index === "number") slots.add(control.collection_index);
    for (const group of control.controls ?? []) for (const [name, child] of Object.entries(group)) {
      all[name] = child;
      visit(child);
    }
  }
  visit(root);
  return { all, slots };
}

it("keeps the receipt and winner name short, with localized multiline bundle hover only", () => {
  const language = detailLanguage([{ id: "q", quest: book(kit) }], lang, names);
  for (const key of [choice, pool]) {
    expect(language.en_US[key]).toBe("§bExplorer kit§r");
    expect(language.en_US[key + ".bundle"]).toBe("§bExplorer kit§r\nTorch ×5\nApple ×2–5");
    expect(parseLang(renderLang("", language.zh_CN))[key + ".bundle"]).toBe("§b探险礼包§r\n火把 ×5\n苹果 ×2–5");
  }
});

it("truncates whole rows and includes the suffix and rarity codes in the 255-character limit", () => {
  const quest = book({ ...kit, items: Array(8).fill(kit.items[0]) });
  const key = choice + ".bundle";
  const strings = detailLanguage([{ id: "q", quest }], lang, { "demo:torch": { zh_CN: "火".repeat(50), en_US: "T".repeat(50) } });
  for (const [locale, suffix] of [["zh_CN", "...另有 4 项"], ["en_US", "...and 4 more"]]) {
    const text = strings[locale][key];
    expect(text.length).toBeLessThanOrEqual(255);
    expect(text.split("\n")).toHaveLength(6);
    expect(text.endsWith("\n" + suffix)).toBe(true);
  }
});

it("reuses the existing choice and lottery slots for bundle hover and keeps the winner label separate", () => {
  const view = (entry: LeafReward) => controls(questDetailUi(book(entry), "q", 10, lang));
  const { all, slots } = view(kit);
  expect(slots).toEqual(view({ type: "item", itemId: "demo:apple", count: 1 }).slots);
  expect(Math.max(...slots)).toBeLessThan(10 + DETAIL_SLOTS);
  expect(JSON.stringify(all.option_target_0)).toContain(choice + ".bundle");
  expect(JSON.stringify(all.idle_bundle_3)).toContain(pool + ".bundle");
  expect(JSON.stringify(all.won_bundle_0)).toContain(pool + ".bundle");
  expect(JSON.stringify(all.reward_target_2)).toContain("tzgq.detail.q.reward.2.pool.0.bundle");
  expect(all.lottery_text_0.text).toBe(pool);
});
