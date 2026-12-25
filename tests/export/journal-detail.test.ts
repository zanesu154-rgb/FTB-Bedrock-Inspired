import { expect, it } from "vitest";
import { DETAIL_PIN_SLOT, DETAIL_PROGRESS_START, hasTag } from "../../src/export/detailUi";
import { journalDetails } from "../../src/export/journalDetailUi";
import { JOURNAL_RIGHT_CONTENT } from "../../src/export/journal";
import type { UiControl } from "../../src/export/jsonUi";
import { buildLayouts } from "../../src/export/layout";
import { parseLang } from "../../src/schema/lang";
import { textWidth } from "../../src/export/tooltipText";
import { registered } from "../../src/i18n/registry";
import { journalLang } from "../../src/skin/journalLang";
import { loadTemplate, minimal } from "../helpers";

function child(control: UiControl, name: string) {
  const found = control.controls?.find(group => group[name])?.[name];
  if (!found) throw Error("Missing control " + name);
  return found;
}

it("keeps all journal conditions and rewards in the scrollable body and the pin and claim actions outside it", async () => {
  const config = minimal();
  const quest = config.campaigns[0].quests[0];
  quest.conditions = Array.from({ length: 6 }, (_, i) => i ? { id: "goal" + i, type: "kill" as const, entityId: "minecraft:zombie", count: 8 } : { id: "goal0", type: "checkmark" as const });
  const leaf = { type: "item", itemId: "minecraft:apple", count: 1 } as const;
  quest.rewards = [
    { id: "choose", type: "choice", options: [leaf, { ...leaf, itemId: "minecraft:carrot" }] },
    { id: "roll", type: "random", pool: [{ reward: leaf, weight: 1 }] },
    { id: "stack", type: "item", itemId: "minecraft:torch", count: 12 },
  ];
  const { pages } = await buildLayouts(config, undefined, true);
  const d = pages[0].detailStart!;
  const { controls, definitions } = journalDetails(pages, undefined, new Map());
  const root = { controls };
  const detail = child(root, "tzgq_detail_" + pages[0].details![0].id);
  const scroll = child(child(detail, "body"), "body_scroll@common.scrolling_panel");
  const body = definitions[String(scroll.$scrolling_content).slice("chest.".length)];
  expect(child(body, "description").text).toBe(quest.descriptionKey);
  for (let i = 0; i < 6; i++) {
    const row = child(body, "condition_" + i);
    expect(row.controls?.some(group => group.progress_line)).toBe(false);
    expect(child(row, "name").offset).toEqual([22, 0]);
    const count = child(row, "count");
    expect(count).toMatchObject({
      offset: [22, 12], size: [expect.any(Number), 9], anchor_from: "top_left", anchor_to: "top_left",
      collection_index: d + 5 + i,
    });
    // The bar starts 3 after the count, whose width fits the widest "n/n" at scale 1.
    expect(child(row, "bar@chest.journal_progress_" + i).offset).toEqual([22 + Number(count.size?.[0]) + 3, 15]);
    expect(child(count, "text").font_scale_factor).toBe(1);
    expect(child(count, "text")).toMatchObject({
      text: "#hover_text", collection_index: d + DETAIL_PROGRESS_START + i, shadow: false, color: [0.23, 0.17, 0.13],
    });
    expect(child(count, "text").bindings).toEqual([
      { binding_name: "#hover_text", binding_type: "collection", binding_collection_name: "container_items", binding_condition: "always" },
    ]);
    expect(child(row, "completed")).toMatchObject({
      collection_index: d + 5 + i, offset: [22, 12], anchor_from: "top_left",
    });
    expect(child(row, "completed").bindings?.some(binding => binding.source_property_name === hasTag("|show_done|"))).toBe(true);
    expect(child(row, "action").collection_index).toBe(d + 5 + i);
    expect(child(row, "action").bindings?.some(binding => binding.source_property_name === hasTag("|show_action|"))).toBe(true);
    expect(child(child(row, "action"), "press").collection_index).toBe(d + 17 + i);
    expect(child(row, "badge")).toMatchObject({ size: [7, 7], offset: [12, 14] });
    expect(child(row, "completed").text).toBe("tzgq.ui.journal_done");
    expect(row.controls?.some(group => group.empty)).toBe(false);
    const bar = child(row, "bar@chest.journal_progress_" + i);
    expect(bar.size).toEqual([60, 3]);
    const visit = (control: UiControl) => {
      if (typeof control.offset?.[1] === "number" && typeof control.size?.[1] === "number") {
        expect(control.offset[1] + control.size[1]).toBeLessThanOrEqual(23);
      }
      for (const group of control.controls ?? []) for (const nested of Object.values(group)) visit(nested);
    };
    visit(row);
    expect(child(row, "action").controls?.find(group => group.caption)?.caption.layer).toBe(8);
    expect(child(child(child(row, "action"), "caption"), "text")).toMatchObject({
      text: "tzgq.ui.journal_" + (i ? "auto" : "verify"), anchor_from: "center", size: ["default", "default"],
    });
    // The action shares the second line with the count and bar; the name spans the row.
    expect(child(row, "action")).toMatchObject({ anchor_from: "bottom_right", offset: [-1, 0], size: [38, 11] });
    expect(child(row, "name").size).toEqual(["100% - 24px", 11]);
    // One image per bar: each control here is drawn for every condition of every quest.
    const progress = definitions["journal_progress_" + i];
    expect(progress.controls).toHaveLength(2);
    expect(child(progress, "fill")).toMatchObject({ collection_index: d + 5 + i, size: [60, 3] });
  }
  const tasksLine = child(child(body, "tasks"), "line");
  const rewardsLine = child(child(body, "rewards"), "line");
  expect(tasksLine).toMatchObject({ type: "stack_panel", size: ["100%", 10], anchor_from: "bottom_left", anchor_to: "bottom_left" });
  expect(rewardsLine).toMatchObject({ type: "stack_panel", size: ["100%", 10], anchor_from: "bottom_left", anchor_to: "bottom_left" });
  const tasksAmountPanel = child(tasksLine, "amount");
  // The bound label keeps its own collection_panel; directly under the stack it loses the slot binding.
  expect(tasksAmountPanel).toMatchObject({ type: "collection_panel", collection_name: "container_items", size: [expect.any(Number), 10] });
  const tasksAmount = child(tasksAmountPanel, "text");
  const rewardsAmount = child(child(rewardsLine, "amount"), "text");
  // Slot-bound text is empty at layout time, so the width is fixed to the widest "n/n".
  // Numbers sit 1 lower so their baseline meets the dots.
  expect(tasksAmount).toMatchObject({ type: "label", text_alignment: "right", text: "#hover_text", collection_index: d + 37, offset: [0, 1], font_scale_factor: 1 });
  expect(tasksAmountPanel.size?.[0]).toBeGreaterThan(0);
  expect(rewardsAmount).toMatchObject({ type: "label", offset: [0, 1], text_alignment: "right", font_scale_factor: 1 });
  expect(child(tasksLine, "caption")).toMatchObject({ size: ["default", 10], font_scale_factor: 1 });
  expect(child(rewardsLine, "caption")).toMatchObject({ size: ["default", 10], font_scale_factor: 1 });
  expect(child(child(tasksLine, "dots"), "line")).toMatchObject({ size: ["100%", 1], offset: [0, -1], anchor_from: "bottom_left" });
  expect(child(child(rewardsLine, "dots"), "line")).toMatchObject({ size: ["100%", 1], offset: [0, -1], anchor_from: "bottom_left" });
  expect(tasksAmount.bindings).toEqual([
    { binding_name: "#hover_text", binding_type: "collection", binding_collection_name: "container_items", binding_condition: "always" },
  ]);
  const items = child(body, "items");
  expect(child(items, "reward_claimable_2")).toMatchObject({
    collection_index: d + 13, texture: "textures/tzgq/journal/journal_badge_claimable", size: [7, 7],
  });
  expect(child(items, "reward_claimable_2").bindings?.some(binding => binding.source_property_name === hasTag("|show_claimable|"))).toBe(true);
  expect(child(items, "reward_done_2").texture).toBe("textures/tzgq/journal/journal_badge_done");
  expect(child(items, "reward_done_2").bindings?.some(binding => binding.source_property_name === hasTag("|show_claimed|"))).toBe(true);
  const badge = child(items, "reward_count_2");
  expect(badge.bindings?.some(binding => binding.source_property_name === hasTag("|show_qty|"))).toBe(true);
  const mark = child(badge, "quantity");
  expect(badge.size).toEqual([18, 18]);
  expect(mark.size).toEqual([17, 9]);
  expect(mark.offset).toEqual([-1, -1]);
  expect(Number(badge.size![0]) + Number(mark.offset![0]) - Number(mark.size![0])).toBeGreaterThanOrEqual(0);
  expect(Number(badge.size![1]) + Number(mark.offset![1]) - Number(mark.size![1])).toBeGreaterThanOrEqual(0);
  expect(child(detail, "choice_dialog_0").collection_index).toBe(d + 4);
  expect(child(detail, "lottery_dialog_1").collection_index).toBe(d + 4);
  const lottery = child(child(detail, "lottery_dialog_1"), "dialog");
  expect(lottery.size?.[0]).toBe(192);
  expect(child(lottery, "lottery_text_title")).toMatchObject({
    color: [168 / 255, 106 / 255, 0], text: expect.stringMatching(/\.paper$/),
  });
  expect(child(lottery, "reel").offset?.[0]).toBe(11);
  expect(child(child(lottery, "reel"), "fade_left").texture).toBe("textures/tzgq/journal/journal_lot_fade_left");
  expect(child(child(lottery, "reel"), "fade_left").color).toBeUndefined();
  expect(child(lottery, "frame_common").texture).toBe("textures/tzgq/journal/journal_lot_frame");
  expect(child(lottery, "frame_common").offset?.[0]).toBe(80);
  expect(lottery.controls?.some(group => group.reel_bg)).toBe(false);
  const shared = child(root, "journal_shared");
  expect(child(shared, "confirmation").collection_index).toBe(d + 4);
  const confirmation = child(child(shared, "confirmation"), "dialog");
  expect(child(confirmation, "frame").texture).toBe("textures/tzgq/journal/journal_sheet");
  expect(confirmation.size?.[0]).toBe(192);
  const prompts = ["claim", "consume", "claim_all_quest"].map(kind => child(confirmation, kind));
  expect(new Set(prompts.map(prompt => prompt.bindings?.find(binding => binding.target_property_name === "#visible")?.source_property_name)).size).toBe(3);
  for (const [index, kind] of ["claim", "consume", "claim_all_quest"].entries()) {
    expect(prompts[index].bindings?.some(binding => binding.source_property_name === hasTag("|" + kind + "|"))).toBe(true);
  }
  const footer = child(shared, "footer");
  for (const tag of ["pin", "unpin", "pin_limit", "claim", "claim_all_quest", "inspect"]) {
    const button = child(footer, tag);
    const hit = child(button, "press");
    const pin = tag.includes("pin");
    expect(hit.collection_index).toBe(d + (pin ? DETAIL_PIN_SLOT : 1));
    expect(child(footer, "inspect").collection_index).toBe(d + 1);
    // Pin state slots carry the action name alone, without the generic enabled marker.
    expect(hit.bindings?.some(b => b.source_property_name === hasTag(pin ? "|" + tag + "|" : "|enabled|"))).toBe(true);
  }
});

it("references the shared progress bar at the first-pack size without a visibility gate", async () => {
  const config = minimal();
  config.campaigns[0].quests[0].conditions = [{ id: "kills", type: "kill", entityId: "minecraft:zombie", count: 2 }];
  const { pages } = await buildLayouts(config, undefined, true);
  const { controls, definitions } = journalDetails(pages, undefined, new Map());
  const detail = child({ controls }, "tzgq_detail_" + pages[0].details![0].id);
  const scroll = child(child(detail, "body"), "body_scroll@common.scrolling_panel");
  const body = definitions[String(scroll.$scrolling_content).slice("chest.".length)];
  const row = child(body, "condition_0");
  expect(child(row, "name").offset).toEqual([22, 0]);
  const count = child(row, "count");
  expect(count).toMatchObject({ offset: [22, 12], size: [expect.any(Number), 9], anchor_from: "top_left", anchor_to: "top_left", collection_index: pages[0].detailStart! + 5 });
  expect(child(count, "text")).toMatchObject({
    text: "#hover_text", collection_index: pages[0].detailStart! + DETAIL_PROGRESS_START, color: [0.23, 0.17, 0.13],
  });
  expect(child(count, "text").bindings).toEqual([
    { binding_name: "#hover_text", binding_type: "collection", binding_collection_name: "container_items", binding_condition: "always" },
  ]);
  const bar = child(row, "bar@chest.journal_progress_0");
  expect(bar).toMatchObject({ size: [60, 3], offset: [22 + Number(count.size?.[0]) + 3, 15], collection_index: pages[0].detailStart! + 5 });
  expect(bar.bindings?.some(binding => binding.source_property_name === hasTag("|show_bar|"))).toBe(true);
  expect(child(row, "completed").offset).toEqual([22, 12]);
  expect(child(definitions.journal_progress_0, "fill")).toMatchObject({ size: [60, 3] });
});

it("opens a choice's tooltip under its option, inside the book, in light text", async () => {
  const config = minimal();
  const item = (itemId: string) => ({ type: "item", itemId, count: 6 }) as const;
  config.campaigns[0].quests[0].rewards = [{ id: "choose", type: "choice", options: [item("minecraft:bread"), item("minecraft:torch"), item("minecraft:apple")] }];
  const { pages } = await buildLayouts(config, undefined, true);
  const { controls } = journalDetails(pages, undefined, new Map());
  const dialog = child(child(child({ controls }, "tzgq_detail_" + pages[0].details![0].id), "choice_dialog_0"), "dialog");
  for (let i = 0; i < 3; i++) {
    const tips: UiControl[] = [];
    const walk = (control: UiControl) => {
      for (const group of control.controls ?? []) for (const [key, nested] of Object.entries(group)) {
        if (key === "highlight") tips.push(nested);
        walk(nested);
      }
    };
    walk(child(dialog, "option_target_" + i));
    expect(tips.length).toBeGreaterThan(0);
    for (const tip of tips) {
      // Targets are 20 square: centred, just below.
      expect(tip.offset).toEqual([10, 22]);
      expect(child(tip, "background").anchor_from).toBe("top_middle");
      for (const row of child(tip, "body_text").controls!) for (const text of Object.values(row)) expect(text.color ?? [1, 1, 1]).not.toEqual([0.23, 0.17, 0.13]);
    }
  }
});

it("keeps every footer caption inside its button in all languages", async () => {
  const { pages } = await buildLayouts(minimal(), undefined, true);
  const captions = new Set<string>();
  const visit = (control: UiControl, footer: boolean) => {
    for (const group of control.controls ?? []) for (const [name, nested] of Object.entries(group)) {
      if (footer && name === "text" && nested.text?.startsWith("tzgq.ui.")) captions.add(nested.text);
      visit(nested, footer || name === "footer");
    }
  };
  const board = { id: "b", titleKey: "b", icon: "minecraft:book", slots: 1, capacity: 1, pools: [] } as never;
  for (const source of [undefined, board]) for (const group of journalDetails(pages, undefined, new Map(), undefined, undefined, undefined, undefined, source).controls) visit({ controls: [group] }, false);
  expect([...captions]).toEqual(expect.arrayContaining(["tzgq.ui.journal_limit", "tzgq.ui.bounty_accept", "tzgq.ui.journal_inspect", "tzgq.ui.journal_lock"]));
  const width = (JOURNAL_RIGHT_CONTENT.width - 16) / 2 - 2;
  for (const { id } of registered) {
    const texts = { ...parseLang(new TextDecoder().decode(loadTemplate().get(`Quests_RP/texts/${id}.lang`)!)), ...journalLang(id) };
    for (const caption of captions) {
      const icon = /_lock$|_unlock$|\.(un)?pin$/.test(caption) ? 10 : 0;
      expect([id, caption, texts[caption], textWidth(texts[caption]) + icon <= width]).toEqual([id, caption, texts[caption], true]);
    }
  }
});
