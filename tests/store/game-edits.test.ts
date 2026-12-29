import { beforeEach, expect, it } from "vitest";
import { questPrint } from "../../src/export/questPrint";
import { pageEdges } from "../../src/schema/edges";
import type { LangPack } from "../../src/schema/lang";
import { questConfigSchema, type Quest, type QuestConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { linkQuests, useEditor } from "../../src/store/editorStore";
import { applyEdits, compareEdits, findQuest, mergeProblems, parseEdits, textLocale, type GameEdit } from "../../src/store/gameEdits";
import { context, minimal, node } from "../helpers";
import { loadRuntime } from "../runtime/chest-harness";

type Any = Record<string, any>;
const kill = (count: number, entityId = "minecraft:zombie") => ({ id: "c", type: "kill" as const, entityId, count });
const bread = { id: "r", type: "item" as const, itemId: "minecraft:bread", count: 1 };

function project() {
  const base = minimal(), campaign = base.campaigns[0], chapter = campaign.chapters[0], page = chapter.pages[0];
  const quest = (id: string, x: number, deps: string[], more: Partial<Quest> = {}) => node(id, { chapterId: chapter.id, pageId: page.id, x, y: 40, deps, titleKey: "tzgq.campaign.trail." + id, descriptionKey: `tzgq.campaign.trail.${id}_desc`,
    conditions: [kill(3), { id: "h", type: "reach_height", y: 70, direction: "above" }], rewards: [bread], ...more });
  const config = questConfigSchema.parse({ ...base, campaigns: [{ ...campaign, chapters: [{ ...chapter, pages: [{ ...page, width: 400, height: 120, edges: [{ from: "a", to: "b" }, { from: "b", to: "c", route: "angled" }] }] }],
    quests: [quest("a", 40, []), quest("b", 100, ["a"]), quest("c", 160, ["b"])] }] });
  const titles = Object.fromEntries([campaign.titleKey, chapter.titleKey].map(key => [key, "Title"]));
  const lang: LangPack = { en_US: { ...titles }, zh_CN: { ...titles } };
  for (const id of ["a", "b", "c"]) for (const [locale, word] of [["en_US", "Quest "], ["zh_CN", "\u4efb\u52a1 "]] as const) Object.assign(lang[locale], { ["tzgq.campaign.trail." + id]: word + id, [`tzgq.campaign.trail.${id}_desc`]: word + id + " text" });
  return { config, lang, id: campaign.id };
}

/** Changes quests with the scripts of the pack and reads what they keep in the world. */
function play({ config, lang, id }: ReturnType<typeof project>, changes: Record<string, (draft: Any) => void>, locale = "zh_CN", saved = new Map<string, string>()) {
  const world = { getDynamicProperty: (key: string) => saved.get(key), setDynamicProperty: (key: string, value?: string) => { if (value === undefined) saved.delete(key); else saved.set(key, value); } };
  const { campaigns, indexCampaignEvents } = loadRuntime<Any>("config/index.js", ["campaigns", "indexCampaignEvents"], { config: structuredClone(config) });
  const store = loadRuntime<Any>("edit/store.js", ["storeDraft", "draftOf", "editVersion", "loadEdits"], { questTexts: Object.fromEntries(Object.entries(lang).map(([locale, table]) => [locale, { [id]: Object.fromEntries(config.campaigns[0].quests.map(quest => [quest.id, [table[quest.titleKey], table[quest.descriptionKey]]])) }])), world, campaigns, indexCampaignEvents, bookPrint: "x",
    questPrints: { [id]: Object.fromEntries(config.campaigns[0].quests.map(quest => [quest.id, questPrint(quest, lang)])) }, chapterUnlocked: () => true });
  store.loadEdits();
  const campaign = campaigns.get(id);
  for (const [questId, change] of Object.entries(changes)) {
    const quest = campaign.questsById.get(questId), draft = store.draftOf(quest);
    change(draft);
    expect(store.storeDraft(campaign, quest, draft, store.editVersion(quest), () => true, locale)).toEqual([]);
  }
  return { saved: new Map(saved), quest: (questId: string) => campaign.questsById.get(questId), edits: parseEdits(saved).edits };
}
const check = (config: QuestConfig, lang: LangPack) => validate(config, context({ lang }));
const compare = ({ config, lang }: { config: QuestConfig; lang: LangPack }, edits: GameEdit[]) => compareEdits(config, lang, edits, linkQuests, check);

let game: ReturnType<typeof project>;
beforeEach(() => { game = project(); });

it("starts from a project without errors", () => {
  expect(check(game.config, game.lang).filter(issue => issue.severity === "error")).toEqual([]);
});

it("makes the quest of the project the one of the game", () => {
  const { edits, quest, saved } = play(game, {
    a: draft => { Object.assign(draft, { title: "5 things", about: "one\ntwo", optional: true, repeatable: { cooldownSec: 60 }, autoClaim: true }); draft.conditions[0].count = 9; draft.conditions.push({ type: "collect", itemId: "minecraft:dirt", count: 4 }); },
    b: draft => { draft.conditions[0].entityId = "minecraft:cow"; draft.rewards = [{ type: "xp", unit: "levels", amount: 2 }]; },
  });
  const { rows, same, missing } = compare(game, edits);
  expect({ same, missing }).toEqual({ same: 0, missing: [] });
  for (const row of rows) {
    const { conditions, rewards } = quest(row.questId);
    expect(row).toMatchObject({ changed: false, problems: [], after: { conditions, rewards } });
  }
  const next = applyEdits(game.config, game.lang, rows, linkQuests);
  expect(findQuest(next.config, game.id, "a")).toMatchObject({ optional: true, repeatable: { cooldownSec: 60 }, autoClaim: true, x: 40, titleKey: "tzgq.campaign.trail.a" });
  expect(next.lang.zh_CN).toMatchObject({ "tzgq.campaign.trail.a": "5 things", "tzgq.campaign.trail.a_desc": "one\ntwo", "tzgq.campaign.trail.b": "\u4efb\u52a1 b" });
  expect(next.lang.en_US).toEqual(game.lang.en_US);
  // The game with the merged pack agrees: only its notes about the rewards are left.
  const again = play({ ...game, ...next }, {}, "zh_CN", saved);
  expect(again.edits).toEqual([]);
  expect(again.quest("a")).not.toHaveProperty("edited");
  // The same world once more: nothing is left to do.
  expect(compare(next, edits)).toMatchObject({ rows: [], same: 2 });
});

it("sees quests that were changed on the web as well, and keeps what the game never saw", () => {
  const { edits } = play(game, { a: draft => { draft.conditions[0].count = 9; draft.conditions.splice(1, 1); } });
  const web = structuredClone(game);
  web.config.campaigns[0].quests[0].x = 60;
  expect(compare(web, edits).rows[0].changed).toBe(false);
  web.config.campaigns[0].quests[0].conditions.push({ id: "new", type: "checkmark" });
  const [row] = compare(web, edits).rows;
  expect(row.changed).toBe(true);
  // Removed in the game, not added on the web: gone.
  expect(row.after.conditions).toEqual([kill(9), { id: "new", type: "checkmark" }]);
  // The pack made from it, still with the change in the world, shows the same in the game.
  const later = play(web, {}, "zh_CN", new Map(play(game, { a: draft => { draft.conditions[0].count = 9; draft.conditions.splice(1, 1); } }).saved));
  expect(later.quest("a").conditions).toEqual(row.after.conditions);
  web.lang.zh_CN["tzgq.campaign.trail.a"] = "Other";
  expect(compare({ config: game.config, lang: web.lang }, edits).rows[0].changed).toBe(true);
});

it("can take out every reward", () => {
  const { edits, quest } = play(game, { a: draft => { draft.rewards = []; } });
  expect(quest("a").rewards).toEqual([]);
  expect(compare(game, edits).rows[0].after.rewards).toEqual([]);
});

it("moves lines with the prerequisites, also when quests change places", () => {
  const { edits } = play(game, { c: draft => { draft.deps = ["a"]; }, b: draft => { draft.deps = ["a", "c"]; draft.depMode = "count"; draft.depCount = 1; } });
  const { rows } = compare(game, edits);
  expect(rows.map(row => row.problems)).toEqual([[], []]);
  const next = applyEdits(game.config, game.lang, rows, linkQuests).config;
  expect(findQuest(next, game.id, "b")).toMatchObject({ deps: ["a", "c"], depMode: "count", depCount: 1 });
  const page = next.campaigns[0].chapters[0];
  expect(pageEdges(next, game.id, page.id, page.pages[0].id)).toEqual(expect.arrayContaining([{ from: "a", to: "b" }, { from: "a", to: "c" }, { from: "c", to: "b" }]));
  expect(pageEdges(next, game.id, page.id, page.pages[0].id)).toHaveLength(3);
});

it("blocks what the project cannot have, and only that", () => {
  const circle = play(game, { a: draft => { draft.deps = []; draft.conditions[0].count = 4; } }).edits;
  circle[0].patch.deps = ["c"];
  const fine = play(game, { b: draft => { draft.title = "Fine"; } }).edits;
  const broken: GameEdit = { campaignId: game.id, questId: "c", patch: { v: 1, conditions: [{ id: "x", type: "kill", entityId: "minecraft:cow", count: -1 }] } };
  const { rows } = compare(game, [...circle, ...fine, broken]);
  expect(rows.map(row => [row.questId, row.problems.length > 0])).toEqual([["a", true], ["b", false], ["c", true]]);
  expect(mergeProblems(game.config, game.lang, [rows[1]], linkQuests, check)).toEqual([]);
  expect(mergeProblems(game.config, game.lang, rows, linkQuests, check)).not.toEqual([]);
});

it("skips what it cannot read or find", () => {
  const { edits, unreadable } = parseEdits(new Map([["tzgq:e1:book:x", '{"v":1,"title":"T"}'], ["tzgq:e1:book:y", "{"], ["tzgq:e1:book:z", '{"title":"old"}'], ["tzgq:e1:book:w", '{"v":1,"conditions":{}}'], ["other", "x"]]));
  expect({ unreadable, edits }).toEqual({ unreadable: 3, edits: [{ campaignId: "book", questId: "x", patch: { v: 1, title: "T" } }] });
  expect(compare(game, edits)).toEqual({ rows: [], same: 0, missing: ["book/x"] });
  expect([textLocale("zh_TW"), textLocale("en_GB"), textLocale("ja_JP"), textLocale("de_DE"), textLocale(undefined)]).toEqual(["zh_CN", "en_US", "ja_JP", "en_US", "en_US"]);
});

it("gives a quest its own text when it shared one", () => {
  for (const quest of game.config.campaigns[0].quests) quest.descriptionKey = "tzgq.campaign.trail.a_desc";
  const { edits } = play(game, { b: draft => { draft.about = "Mine"; } });
  const next = applyEdits(game.config, game.lang, edits, linkQuests);
  const key = findQuest(next.config, game.id, "b")!.descriptionKey;
  expect(key).not.toBe("tzgq.campaign.trail.a_desc");
  expect([next.lang.zh_CN[key], next.lang.en_US[key], next.lang.zh_CN["tzgq.campaign.trail.a_desc"]]).toEqual(["Mine", "Quest a text", "\u4efb\u52a1 a text"]);
});

it("remembers the language of a text while others change the rest", () => {
  const first = play(game, { a: draft => { draft.title = "\u65b0"; } }, "zh_CN");
  const second = play(game, { a: draft => { draft.conditions[0].count = 5; draft.about = "New"; } }, "en_US", first.saved);
  expect(second.edits[0].patch).toMatchObject({ titleIn: "zh_CN", aboutIn: "en_US" });
});

it("is one step in the history", () => {
  useEditor.setState({ config: game.config, lang: game.lang, campaignId: game.id, projectId: null, history: [{ config: game.config, lang: game.lang }], historyIndex: 0 });
  useEditor.getState().mergeGameEdits(play(game, { a: draft => { draft.title = "T"; draft.rewards = []; }, c: draft => { draft.deps = ["a"]; } }).edits);
  expect(useEditor.getState().lang.zh_CN["tzgq.campaign.trail.a"]).toBe("T");
  expect(findQuest(useEditor.getState().config, game.id, "c")!.deps).toEqual(["a"]);
  useEditor.getState().undo();
  expect([useEditor.getState().config, useEditor.getState().lang]).toEqual([game.config, game.lang]);
});
