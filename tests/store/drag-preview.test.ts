import { expect, it } from "vitest";
import { canvasViewport, projectBook, visibleCanvasGuide } from "../../src/editor/canvasFit";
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

function canvasOf(config: ReturnType<typeof loadSampleConfig>) {
  return canvasViewport(projectBook(config.campaigns, { kind: "desktop" }), "prototype");
}

it.each([["left", -40, 40], ["right", 400, 40], ["top", 40, -30]] as const)("dragging past the %s edge grows the page and keeps the canvas guide on the game viewport", (side, x, y) => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  const quest = config.campaigns[0].quests.find(entry => entry.id === "ready")!;
  const beforeCanvas = canvasOf(config);
  const before = visibleCanvasGuide(page, beforeCanvas);
  useEditor.setState({ config, lang: sampleLang, projectId: null, bookTarget: { kind: "desktop" }, campaignId: "trail",
    chapterId: chapter.id, pageId: page.id, history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const store = useEditor.getState();
  store.setDragPreview({ kind: "nodes", positions: { [quest.id]: { x, y } },
    delta: { x: x - quest.x, y: y - quest.y }, pointer: { x, y } });
  store.finishDrag();
  const next = useEditor.getState();
  const resized = next.config.campaigns[0].chapters[0].pages[0];
  if (side === "top") expect(resized.height).toBeGreaterThan(page.height);
  else expect(resized.width).toBeGreaterThan(page.width);
  const afterCanvas = canvasOf(next.config);
  const after = visibleCanvasGuide(resized, afterCanvas);
  expect(afterCanvas.width).toBe(beforeCanvas.width);
  expect(after.width).toBe(before.width);
  expect(after.width).toBe(afterCanvas.width);
  expect(after.width).not.toBe(resized.width);
});

it.each(["handle", "drag"] as const)("grows northwest through %s, shifts existing waypoints, then restores the page in one undo", action => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  page.edges = [{ from: "ready", to: "supplies", waypoints: [{ x: 60, y: 44 }], route: "manual" }];
  const quest = config.campaigns[0].quests.find(entry => entry.id === "ready")!;
  const other = config.campaigns[0].quests.find(entry => entry.id === "supplies")!;
  const x = -20, y = -30;
  const shift = { x: 45, y: 55 };
  useEditor.setState({ config, lang: sampleLang, projectId: null, bookTarget: { kind: "desktop" }, campaignId: "trail",
    chapterId: chapter.id, pageId: page.id, history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const store = useEditor.getState();
  if (action === "handle") store.resizePage(page.width + shift.x, page.height + shift.y, shift);
  else {
    store.setDragPreview({ kind: "nodes", positions: { [quest.id]: { x, y } },
      delta: { x: x - quest.x, y: y - quest.y }, pointer: { x, y } });
    store.finishDrag();
  }
  const next = useEditor.getState();
  const updated = next.config.campaigns[0];
  expect(updated.chapters[0].pages[0]).toMatchObject({ width: page.width + shift.x, height: page.height + shift.y,
    edges: [{ waypoints: [{ x: 60 + shift.x, y: 44 + shift.y }] }] });
  expect(updated.quests.find(entry => entry.id === other.id)).toMatchObject({ x: other.x + shift.x, y: other.y + shift.y });
  expect(updated.quests.find(entry => entry.id === quest.id)).toMatchObject({
    x: (action === "handle" ? quest.x : x) + shift.x, y: (action === "handle" ? quest.y : y) + shift.y,
  });
  expect(next.history).toHaveLength(2);
  store.undo();
  expect(useEditor.getState().config).toEqual(config);
});
