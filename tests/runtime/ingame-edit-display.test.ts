import { describe, expect, it, vi } from "vitest";
import { DETAIL_EDITED_SLOTS, EDITED_ABOUT_LINES, EDITED_SLOT } from "../../src/export/detailUi";
import { EDITED_FIELDS } from "../../src/export/editedUi";
import { loadRuntime } from "./chest-harness";

type Any = Record<string, any>;
const bytes = (text: string) => new TextEncoder().encode(text).length;

function setup({ journal = false, quest: extra = {} as Any, locale = "en_US" } = {}) {
  const world = { getDynamicProperty: () => undefined, setDynamicProperty: () => {} };
  const quest = { id: "a", chapterId: "ch", pageId: "p", deps: ["b"], depMode: "all", titleKey: "t.a", descriptionKey: "d.a",
    conditions: [{ id: "g", type: "kill", entityId: "minecraft:zombie", count: 3 }], rewards: [{ id: "r", type: "item", itemId: "minecraft:bread", count: 2 }], ...extra };
  const other = { ...structuredClone(quest), id: "b", deps: [], titleKey: "t.b" };
  const { campaigns, indexCampaignEvents } = loadRuntime<Any>("config/index.js", ["campaigns", "indexCampaignEvents"],
    { config: { schemaVersion: 2, campaigns: [{ id: "book", titleKey: "t", progressMode: "solo", chapters: [{ id: "ch", order: 1 }], quests: [quest, other] }] } });
  const store = loadRuntime<Any>("edit/store.js", ["storeDraft", "draftOf", "editVersion", "editOf", "originalOf", "byteLength", "goalEditing", "goalFields"],
    { world, campaigns, indexCampaignEvents, bookPrint: "b", questPrints: { book: { a: "p1" } }, questTexts: {}, chapterUnlocked: () => true });
  const types = { get: (id: string) => ({ id, localizationKey: "name." + id.slice(10) }) };
  const layouts = { book: { ch: { p: { details: { a: "x-1" } } } } };
  const { ui } = loadRuntime<Any>("ui/session.js", ["ui"], {});
  const text = loadRuntime<Any>("edit/text.js", ["KINDS", "lineOf", "nameKey", "unchanged", "sentence"], { BlockTypes: types, ItemTypes: types, EntityTypes: types, layouts, ui, ...store });
  const { detailSlots, formatCooldown } = loadRuntime<Any>("ui/chestDetail.js", ["detailSlots", "formatCooldown"], {});
  const display = loadRuntime<Any>("edit/display.js", ["decorateDetail", "wrapLines", "titledRow", "titledPin", "fit"], { ...store, ...text, layouts, formatCooldown,
    icons: { item: { stone: "textures/blocks/stone", experience_bottle: "textures/items/experience_bottle" }, entity: { llama: "textures/egg_llama" } },
    entryIcons: { "book/a": [["textures/zombie"], ["textures/bread"]] }, recipeQuests: [],
    lines: { en_US: { kill: "Kill %2 x \u00a7e%1\u00a7r", collect: "Get %2 %1", item: "%2 x %1", levels: "%2 levels", checkmark: "Check" }, ja_JP: { kill: "%1\u3092%2\u4f53" } } });
  const campaign = campaigns.get("book"), target = campaign.questsById.get("a");
  const functions: Any = { ...store, ...text, ...display };
  return { functions, campaign, quest: target,
    edit(change: (draft: Any) => void) {
      const draft = store.draftOf(target);
      change(draft);
      expect(store.storeDraft(campaign, target, draft, store.editVersion(target), () => true)).toEqual([]);
    },
    show(record: Any = { conditions: {}, rewards: {} }, choice?: number): (string | undefined)[] {
      const slots = detailSlots(target, { revision: 0, complete: false, ...record }, "active", undefined, () => 0, 0, undefined, choice, {}, undefined, undefined, undefined, journal);
      while (slots.length < DETAIL_EDITED_SLOTS) slots.push(undefined);
      display.decorateDetail({ player: { clientSystemInfo: { locale } }, campaign, journal, detail: { quest: target, slots } });
      expect(slots).toHaveLength(DETAIL_EDITED_SLOTS);
      const texts = slots.map((slot: Any) => slot?.text);
      for (const value of texts) if (value) expect(bytes(value)).toBeLessThanOrEqual(255);
      return texts;
    } };
}
const picture = (text = "") => Object.values(EDITED_FIELDS).reduce<{ at: number; out: string[] }>(({ at, out }, length) => ({ at: at + length, out: [...out, text.slice(at, at + length).replaceAll("$", "")] }), { at: 0, out: [] }).out;

describe("details of a changed quest", () => {
  it("leaves an untouched quest alone, and only replaces what changed", () => {
    const game = setup();
    expect(game.show()[4]).not.toMatch(/heads|about|entries/);
    game.edit((draft: Any) => { draft.title = "New"; });
    const title = game.show();
    expect(title[4]).toMatch(/\|heads\|\|heads_wide\|$/);
    expect(title[EDITED_SLOT.title]).toBe("\u00a7rNew");
    expect(title[EDITED_SLOT.condition.picture]).toBeUndefined();
    // Settings share the line with the name, which then comes from its key.
    const other = setup();
    other.edit((draft: Any) => { draft.optional = true; draft.repeatable = { cooldownSec: 90 }; });
    const tags = other.show();
    expect(tags[4]).toMatch(/\|heads\|\|heads_narrow\|\|tag_repeat\|\|tag_optional_left\|$/);
    expect(tags[EDITED_SLOT.title]).toBe("\u00a7r%t.a\u00a7r");
    expect(tags[EDITED_SLOT.repeat]).toBe("\u00a7r%tzgq.ui.edit_wait\u00a7r 1m 30s");
  });

  it("writes goals and rewards with their picture, count and a sentence in the player's word order", () => {
    const change = (draft: Any) => {
      draft.conditions[0].entityId = "minecraft:llama";
      draft.conditions.push({ type: "collect", itemId: "x:gem", count: 5 }, { type: "checkmark" });
      draft.rewards.push({ type: "xp", unit: "levels", amount: 4 });
    };
    const game = setup();
    game.edit(change);
    const slots = game.show({ conditions: {}, rewards: {} });
    const { condition, reward } = EDITED_SLOT;
    expect(slots[4]).toContain("|entries||one_condition||one_reward|");
    expect(picture(slots[condition.picture])).toEqual(["textures/egg_llama", "|e||count|", "|submit|", "3"]);
    expect(slots[condition.name]).toBe("\u00a7rKill 3 x \u00a7e%name.llama\u00a7r\u00a7r");
    // No picture is known for it.
    expect(picture(slots[condition.picture + 1])[0]).toBe("textures/tzgq/detail_check_incomplete");
    // The box of a manual check shows its own state.
    expect(slots[7]).toBe("|shown|");
    expect(picture(slots[condition.picture + 2])[0]).toBe("textures/tzgq/detail_check_ready");
    // Untouched entries keep the words and the picture of the pack.
    expect(picture(slots[reward.picture])).toEqual(["textures/bread", "|e|", "|claim|", "2"]);
    expect(slots[reward.name]).toBe("\u00a7r%tzgq.detail.x-1.reward.0\u00a7r");
    expect(picture(slots[reward.picture + 1])).toEqual(["textures/items/experience_bottle", "|e|", "|claim|", "Lv4"]);
    const japanese = setup({ locale: "ja_JP" });
    japanese.edit(change);
    expect(japanese.show()[condition.name]).toBe("\u00a7r%name.llama\u00a7r\u30923\u4f53");
  });

  it("keeps the picture when only the count changed, and uses two rows from the seventh entry", () => {
    const game = setup({ quest: { conditions: [{ id: "g", type: "kill", family: "undead", count: 3, when: { time: "night" } }] } });
    game.edit((draft: Any) => { draft.conditions[0].count = 9; for (let i = 0; i < 6; i++) draft.conditions.push({ type: "checkmark" }); });
    const slots = game.show();
    expect(slots[4]).not.toContain("one_condition");
    expect(picture(slots[EDITED_SLOT.condition.picture])).toEqual(["textures/zombie", "|e||count||night|", "|submit|", "9"]);
    expect(slots[EDITED_SLOT.condition.name]).toBe("\u00a7r%tzgq.detail.x-1.condition.0\u00a7r \u2192 9");
    expect(slots[EDITED_SLOT.condition.picture + 6]).toContain("|e|");
  });

  it("opens the exported dialog of a choice that moved", () => {
    const choice = { id: "c", type: "choice", options: [{ type: "item", itemId: "minecraft:bread", count: 1 }] };
    const game = setup({ quest: { rewards: [{ id: "r", type: "item", itemId: "minecraft:bread", count: 2 }, choice] } });
    game.edit((draft: Any) => { draft.rewards.shift(); });
    expect(game.show({ complete: true, conditions: {}, rewards: {} }, 0)[4]).toMatch(/^\|choice:1\|/);
  });

  it("cuts a long description between lines, never inside a line", () => {
    const game = setup();
    const about = "\u5b57".repeat(310) + "\nlast";
    game.edit((draft: Any) => { draft.about = about; });
    const slots = game.show();
    expect(slots[4]).toContain("|about|");
    const parts = slots.slice(EDITED_SLOT.about, EDITED_SLOT.about + EDITED_ABOUT_LINES);
    expect(parts.filter(part => part !== "|blank|").map(part => part!.replace("\u00a7r", "")).join("\n").replaceAll("\n", "")).toBe(about.replace("\n", ""));
    expect(game.functions.wrapLines("some words that break", 60)).toEqual(["some words", "that break"]);
    expect(game.functions.wrapLines("a\n\nb", 60)).toEqual(["a", "", "b"]);
  });

  it("fills a whole page for the journal, in ink", () => {
    const game = setup({ journal: true });
    game.edit((draft: Any) => { draft.conditions[0].count = 4; });
    const slots = game.show();
    expect(slots[4]).toContain("|body|");
    expect(slots[4]).not.toContain("|entries|");
    expect(slots[EDITED_SLOT.about]).toBe("%d.a\u00a7r");
    expect(slots[EDITED_SLOT.condition.name]).toBe("\u00a7rKill 4 x %name.zombie\u00a7r\u00a7r");
    expect(slots[EDITED_SLOT.repeat]).toBe("\u00a7r1");
  });

  it("names the quest in lists, and hides the line to a quest that is no longer needed", () => {
    const game = setup();
    expect(game.functions.titledRow("a|active|", game.quest)).toBe("a|active||t|".padEnd(32, "_") + "%t.a");
    game.edit((draft: Any) => { draft.title = "5 things"; draft.deps = []; });
    // A text that begins with a digit would stay empty.
    expect(game.quest.titleKey).toBe(" 5 things");
    expect(game.functions.draftOf(game.quest).title).toBe("5 things");
    expect(game.functions.titledPin(game.quest, "1/3")).toBe("|pin:a||t|".padEnd(48, "_") + " 5 things  1/3");
    const { chestSlots } = loadRuntime<Any>("ui/chestSlots.js", ["chestSlots"], {});
    const edge = () => chestSlots({ token: "x/y", actions: [], edges: [{ from: "b", to: "a", texture: "e" }] }, game.campaign.questsById, () => "active", () => "active")[1].text;
    expect(edge()).toBe("textures/tzgq/edge_hidden");
    game.edit((draft: Any) => { draft.deps = ["b"]; });
    expect(edge()).toBe("textures/tzgq/e_active");
  });
});

it("sends the new name along with the toast, one at a time", () => {
  const titles: string[] = [], later: { at: number; job: () => void }[] = [];
  const system = { currentTick: 0, runTimeout: (job: () => void, ticks: number) => later.push({ at: system.currentTick + ticks, job }), clearRun: () => {}, sendScriptEvent: () => {} };
  const { enqueueQuestToast, buildBtbPayload, BTB_HIDE_PAYLOAD } = loadRuntime<Any>("ui/toast.js", ["enqueueQuestToast", "buildBtbPayload", "BTB_HIDE_PAYLOAD"],
    { system, world: {}, toastStyle: "btb", toastMaxVisible: 5, completionToastEnabled: true, toastIds: { "c/a": "q0001", "c/b": "q0002", "c/d": "q0003" }, toastIcons: {}, questVisibility: undefined, scopeFor: undefined, ItemTypes: {}, EntityTypes: {} });
  const player = { id: "p", isValid: true, playSound: vi.fn(), onScreenDisplay: { setTitle: (text: string) => titles.push(text) } };
  const fixed = buildBtbPayload([{ toastId: "q0001" }]).length;
  const send = (id: string, title?: string) => enqueueQuestToast(player, { id: "c" }, { id, titleKey: title ?? "t." + id, ...(title ? { edited: { title: true } } : {}) });
  send("a", "New name");
  send("d");
  send("b", "Second");
  expect(titles.map(text => text.slice(fixed))).toEqual(["New name", "New name"]);
  expect(titles[1]).toContain("Aie0001");
  expect(titles[1]).toContain("q0003");
  for (; system.currentTick < 400; system.currentTick++) for (const row of [...later]) if (row.at <= system.currentTick) { later.splice(later.indexOf(row), 1); row.job(); }
  const names = titles.filter(text => text !== BTB_HIDE_PAYLOAD).map(text => text.slice(fixed));
  expect(names.filter((name, index) => name !== names[index - 1])).toEqual(["New name", "Second"]);
});
