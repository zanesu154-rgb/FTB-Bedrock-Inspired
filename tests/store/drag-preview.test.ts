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


it.each(["desktop", "phone"] as const)("grows the %s page and undoes the move and growth together", kind => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  const quest = config.campaigns[0].quests.find(entry => entry.id === "ready")!;
  const x = page.width + 100;
  const y = page.height + 100;
  useEditor.setState({ config, lang: sampleLang, projectId: null, bookTarget: { kind }, campaignId: "trail",
    chapterId: chapter.id, pageId: page.id, history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const store = useEditor.getState();
  store.setDragPreview({ kind: "nodes", positions: { [quest.id]: { x, y } },
    delta: { x: x - quest.x, y: y - quest.y }, pointer: { x, y } });
  store.finishDrag();
  const next = useEditor.getState();
  const resized = next.config.campaigns[0].chapters[0].pages[0];
  const margin = (quest.frameSize ?? 34) / 2 + 8;
  expect(resized.height).toBe(Math.ceil(y + margin));
  expect(resized.width).toBe(kind === "phone" ? page.width : Math.ceil(x + margin));
  expect(next.config.campaigns[0].quests.find(entry => entry.id === quest.id)).toMatchObject({ x, y });
  expect(next.history).toHaveLength(2);
  store.undo();
  expect(useEditor.getState().config).toEqual(config);
});
