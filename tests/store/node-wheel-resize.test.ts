import { expect, it } from "vitest";
import { frameSize } from "../../src/editor/geometry";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

it("resizes two nodes independently and groups three wheel notches into one undo step", () => {
  const config = loadSampleConfig();
  const [first, second] = config.campaigns[0].quests;
  first.frameSize = 28;
  second.frameSize = 42;
  useEditor.setState({
    config, lang: sampleLang, campaignId: "trail", chapterId: "start", pageId: "route", projectId: null,
    history: [{ config, lang: sampleLang }], historyIndex: 0,
    selection: { kind: "quests", ids: [first.id, second.id] },
  });
  const { resizeSelectedNodes, undo } = useEditor.getState();
  const sizes = () => useEditor.getState().config.campaigns[0].quests.slice(0, 2).map(frameSize);
  resizeSelectedNodes(1, 100);
  resizeSelectedNodes(1, 250);
  resizeSelectedNodes(1, 600);
  expect(sizes()).toEqual([34, 48]);
  expect(useEditor.getState().history).toHaveLength(2);
  undo();
  expect(sizes()).toEqual([28, 42]);

  resizeSelectedNodes(30, 1100);
  expect(sizes()).toEqual([64, 64]);
  resizeSelectedNodes(-30, 1601);
  expect(sizes()).toEqual([20, 20]);
  expect(useEditor.getState().history).toHaveLength(3);
});
