import { expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

it("reorders pages and chapters on the marked side of the drop target", () => {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const campaign = () => useEditor.getState().config.campaigns[0];
  const pages = () => campaign().chapters.find(chapter => chapter.id === "start")!.pages.map(page => page.id);
  const [first, second] = pages();
  const store = useEditor.getState();
  store.reorder("page", first, second, "after");
  expect(pages().slice(0, 2)).toEqual([second, first]);
  store.reorder("page", first, second, "before");
  expect(pages().slice(0, 2)).toEqual([first, second]);
  const chapters = () => [...campaign().chapters].sort((a, b) => a.order - b.order).map(chapter => chapter.id);
  const [firstChapter, secondChapter] = chapters();
  store.reorder("chapter", secondChapter, firstChapter, "before");
  expect(chapters().slice(0, 2)).toEqual([secondChapter, firstChapter]);
});

function setupTree() {
  const config = loadSampleConfig();
  config.campaigns[0].chapterGroups = [{ id: "a", titleKey: "group.a" }, { id: "b", titleKey: "group.b" }];
  config.campaigns[0].chapters[0].group = "a";
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    frozenQuestIds: [], automaticQuestIds: ["rangers/brief"], questNaming: { "rangers/brief": { titleEdited: true } },
    history: [{ config, lang: sampleLang }], historyIndex: 0 });
  return useEditor.getState();
}

it("moves whole groups and changes chapter membership and position in one undo step", () => {
  const store = setupTree();
  const group = (id: string) => ({ kind: "group" as const, parent: "trail", id });
  const chapter = (id: string) => ({ kind: "chapter" as const, parent: "trail", id });
  const trail = () => useEditor.getState().config.campaigns[0];
  expect(store.dropTree(group("b"), group("a"), "before")).toBe(true);
  expect(trail().chapterGroups?.map(g => g.id)).toEqual(["b", "a"]);
  expect(store.dropTree(chapter("beyond"), chapter("start"), "before")).toBe(true);
  expect(trail().chapters[0]).toMatchObject({ id: "beyond", group: "a" });
  store.undo();
  expect(trail().chapters[1].group).toBeUndefined();
  expect(trail().chapterGroups?.[0].id).toBe("b");
});

it("moves pages with their quests, keeps the last source page valid and resolves duplicate IDs", () => {
  const store = setupTree();
  const trail = () => useEditor.getState().config.campaigns[0];
  trail().chapters[0].pages.push({ id: "expedition", width: 158, height: 120 });
  expect(store.dropTree({ kind: "page", parent: "trail/beyond", id: "expedition" },
    { kind: "page", parent: "trail/start", id: "expedition" }, "before")).toBe(true);
  expect(trail().chapters[1].pages).toHaveLength(1);
  expect(trail().chapters[0].pages[2].id).toBe("page_1");
  expect(trail().quests.find(q => q.id === "nether")).toMatchObject({ chapterId: "start", pageId: "page_1", deps: ["supplies", "hunter"] });
  store.undo();
  expect(trail().quests.find(q => q.id === "nether")?.chapterId).toBe("beyond");
});

it("protects campaign dependencies and migrates naming metadata on a safe page transfer", () => {
  const store = setupTree();
  const source = { kind: "page" as const, parent: "rangers/camp", id: "briefing" };
  const target = { kind: "page" as const, parent: "trail/start", id: "route" };
  expect(store.dropTree(target, source, "after")).toBe(false);
  expect(store.dropTree(source, target, "after")).toBe(true);
  expect(useEditor.getState().automaticQuestIds).toEqual(["trail/brief"]);
  store.undo();
  expect(useEditor.getState().questNaming["rangers/brief"]).toEqual({ titleEdited: true });
  store.redo();
  expect(useEditor.getState().config.campaigns[1].quests).toHaveLength(0);
});

it("moves a group across campaigns without reusing its translation key", () => {
  const store = setupTree();
  const id = store.addChapterGroup("独立分组")!;
  expect(store.dropTree({ kind: "group", parent: "trail", id },
    { kind: "campaign", parent: "", id: "rangers" }, "inside")).toBe(true);
  expect(store.addChapterGroup("其他分组")).not.toBe(id);
  const state = useEditor.getState();
  const moved = state.config.campaigns[1].chapterGroups![0];
  expect(state.lang[state.locale][moved.titleKey]).toBe("独立分组");
});
