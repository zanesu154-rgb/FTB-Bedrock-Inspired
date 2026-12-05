import { expect, it } from "vitest";
import { useEditor } from "../../src/store/editorStore";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";

it("keeps group previews outside history and commits the move in one step", () => {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    dragPreview: null, history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const quests = config.campaigns[0].quests.filter(quest => ["ready", "supplies"].includes(quest.id));
  const store = useEditor.getState();
  for (const dx of [1, 2, 3]) {
    const positions = Object.fromEntries(quests.map(quest => [quest.id, { x: quest.x + dx, y: quest.y }]));
    store.setDragPreview({ kind: "nodes", positions, delta: { x: dx, y: 0 }, pointer: { x: 50, y: 40 } });
    expect(useEditor.getState().config).toBe(config);
    expect(useEditor.getState().history).toHaveLength(1);
  }
  store.finishDrag();
  expect(useEditor.getState().history).toHaveLength(2);
  expect(useEditor.getState().dragPreview).toBeNull();
  store.undo();
  expect(useEditor.getState().config).toEqual(config);
});
