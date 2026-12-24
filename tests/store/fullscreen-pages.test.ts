import { expect, it } from "vitest";
import { FULL_TARGET, fullGuides } from "../../src/editor/canvasFit";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

function open(target = FULL_TARGET) {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, skinId: "adrift", bookTarget: target, campaignId: "trail", chapterId: "start", pageId: "route",
    history: [{ config, lang: sampleLang }], historyIndex: 0 });
  useEditor.getState().addPage();
  return useEditor.getState();
}
const page = () => {
  const { config, campaignId, chapterId, pageId } = useEditor.getState();
  return config.campaigns.find(entry => entry.id === campaignId)!.chapters.find(entry => entry.id === chapterId)!.pages.find(entry => entry.id === pageId)!;
};
const quests = () => {
  const { config, pageId } = useEditor.getState();
  return config.campaigns.flatMap(campaign => campaign.quests).filter(quest => quest.pageId === pageId);
};

it("grows a small page only as far as a new quest needs", () => {
  const state = open();
  expect(page()).toMatchObject({ width: 340, height: 140 });
  state.addQuest(100, 70);
  expect(page()).toMatchObject({ width: 340, height: 140 });
  // Left of the page: everything moves over, so the distance between the quests stays.
  state.addQuest(-40, 70);
  expect(page()).toMatchObject({ width: 405, height: 140 });
  expect(quests().map(({ x }) => x)).toEqual([165, 25]);
  // Past the width a computer shows there is no room.
  state.addQuest(page().width + fullGuides("adrift").desktop.width, 70);
  expect(quests()).toHaveLength(2);
});

it("grows a page with a generated row, but not past a computer's width", () => {
  const state = open();
  expect(state.generateChain(5, "y", undefined, { x: 25, y: 25 }, 45)).toBe(true);
  expect(page()).toMatchObject({ width: 340, height: 239 });
  expect(state.generateChain(20, "x", undefined, { x: 80, y: 25 }, 40)).toBe(false);
  expect(quests()).toHaveLength(5);
});

it("leaves the pages of a sized book alone", () => {
  const state = open({ kind: "phone" });
  expect(state.generateChain(5, "y", undefined, { x: 25, y: 25 }, 45)).toBe(false);
});
