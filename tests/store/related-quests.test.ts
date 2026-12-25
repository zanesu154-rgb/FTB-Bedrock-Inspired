import { beforeEach, expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { questConfigSchema } from "../../src/schema/quest";
import { moveOutline } from "../../src/store/outline";
import { useEditor } from "../../src/store/editorStore";

const state = () => useEditor.getState();
const quests = () => state().config.campaigns[0].quests;
const quest = (id: string) => quests().find(entry => entry.id === id)!;
const description = (id: string, locale: "zh_CN" | "en_US" = "zh_CN") => state().lang[locale][quest(id).descriptionKey];

beforeEach(() => {
  const config = loadSampleConfig(), lang = structuredClone(sampleLang);
  Object.assign(config.campaigns[0].chapters[0].pages[0], { width: 900, height: 500 });
  const target = config.campaigns[0].quests.find(entry => entry.id === "supplies")!;
  Object.assign(target, { related: { deps: true, quests: ["ready"] } });
  lang.zh_CN[target.descriptionKey] = "先看[准备](quest:ready)";
  lang.en_US[target.descriptionKey] = "See (quest:ready)";
  useEditor.setState({ config, lang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route", clipboard: null, selection: null,
    skinId: "adrift", history: [{ config, lang }], historyIndex: 0 });
});

it("inserts a link and opens the section as one step to undo", () => {
  state().addQuestLink("ready", "去[下界](quest:nether)");
  expect(quest("ready").related).toEqual({ deps: true });
  expect(description("ready")).toBe("去[下界](quest:nether)");
  expect(questConfigSchema.safeParse(state().config).success).toBe(true);
  state().undo();
  expect(quest("ready").related).toBeUndefined();
  expect(description("ready")).toBe(sampleLang.zh_CN[quest("ready").descriptionKey]);
});

it("switches the section for a selection and keeps what was chosen", () => {
  useEditor.setState({ selection: { kind: "quests", ids: ["ready", "supplies"] } });
  state().setRelated(true);
  expect([quest("ready").related, quest("supplies").related]).toEqual([{ deps: true }, { deps: true, quests: ["ready"] }]);
  state().setRelated(false);
  expect(quests().filter(entry => entry.related)).toEqual([]);
});

it("follows a renamed quest in picks and in every language", () => {
  state().rename("quest", "ready", "first_steps");
  expect(quest("supplies").related!.quests).toEqual(["first_steps"]);
  expect(description("supplies")).toBe("先看[准备](quest:first_steps)");
  expect(description("supplies", "en_US")).toBe("See (quest:first_steps)");
});

it("points links between copied quests to the copies", () => {
  useEditor.setState({ selection: { kind: "quests", ids: ["ready", "supplies"] } });
  state().copyNodes();
  const before = new Set(quests().map(entry => entry.id));
  expect(state().pasteNodes()).toBe(true);
  const added = quests().filter(entry => !before.has(entry.id));
  const copy = added.find(entry => entry.related)!, other = added.find(entry => entry !== copy)!;
  expect(copy.related!.quests).toEqual([other.id]);
  expect(description(copy.id)).toBe(`先看[准备](quest:${other.id})`);
  expect(description("supplies")).toBe("先看[准备](quest:ready)");
});

it("drops picks of deleted quests", () => {
  useEditor.setState({ selection: { kind: "quest", id: "ready" } });
  state().deleteSelection();
  expect(quest("supplies").related).toEqual({ deps: true });
});

it("lists quests of its own series only after a chapter moves", () => {
  const config = structuredClone(state().config), [trail, other] = config.campaigns;
  for (const entry of trail.quests) { entry.deps = []; delete entry.reveal; }
  for (const chapter of trail.chapters) { delete chapter.requires; for (const page of chapter.pages) delete page.edges; }
  trail.quests.find(entry => entry.id === "supplies")!.related!.quests = ["nether", "ready"];
  const moved = moveOutline(config, { kind: "chapter", parent: "trail", id: "beyond" }, { kind: "campaign", parent: "", id: other.id }, "inside", [])!;
  expect(moved.config.campaigns[0].quests.find(entry => entry.id === "supplies")!.related).toEqual({ deps: true, quests: ["ready"] });
  expect(questConfigSchema.safeParse(moved.config).success).toBe(true);
});
