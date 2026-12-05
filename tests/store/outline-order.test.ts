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
