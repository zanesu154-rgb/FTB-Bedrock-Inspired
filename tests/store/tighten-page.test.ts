import { expect, it } from "vitest";
import { useEditor } from "../../src/store/editorStore";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";

it("tightens around manual waypoints and node frames and can undo the size change", () => {
  const config = loadSampleConfig();
  const page = config.campaigns[0].chapters[0].pages[0];
  page.edges = [{ from: "ready", to: "supplies", route: "manual", waypoints: [{ x: 160, y: 112 }] }];
  useEditor.setState({
    config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route", edgeWidth: 6,
    history: [{ config, lang: sampleLang }], historyIndex: 0,
  });
  const editor = useEditor.getState();
  editor.tightenPage();
  const current = () => useEditor.getState().config.campaigns[0].chapters[0].pages[0];
  expect(current()).toMatchObject({ width: 171, height: 123 });
  editor.undo();
  expect(current()).toEqual(page);
});
