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


it.each(["desktop", "phone"] as const)("keeps the %s page size when a node is dragged outside", kind => {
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
  expect(next.config.campaigns[0].chapters[0].pages[0]).toMatchObject({ width: page.width, height: page.height });
  expect(next.config.campaigns[0].quests.find(entry => entry.id === quest.id)).toMatchObject({ x, y });
  expect(next.history).toHaveLength(2);
  store.undo();
  expect(useEditor.getState().config).toEqual(config);
});

it.each([["left", -40, 40], ["right", 400, 40], ["top", 40, -30]] as const)("dragging past the %s edge leaves the page bounds unchanged", (_side, x, y) => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  const quest = config.campaigns[0].quests.find(entry => entry.id === "ready")!;
  useEditor.setState({ config, lang: sampleLang, projectId: null, bookTarget: { kind: "desktop" }, campaignId: "trail",
    chapterId: chapter.id, pageId: page.id, history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const store = useEditor.getState();
  store.setDragPreview({ kind: "nodes", positions: { [quest.id]: { x, y } },
    delta: { x: x - quest.x, y: y - quest.y }, pointer: { x, y } });
  store.finishDrag();
  const next = useEditor.getState();
  expect(next.config.campaigns[0].chapters[0].pages[0]).toMatchObject({ width: page.width, height: page.height });
  expect(next.config.campaigns[0].quests.find(entry => entry.id === "ready")).toMatchObject({ x, y });
  expect(next.config.campaigns[0].quests.find(entry => entry.id === "supplies")).toMatchObject({
    x: config.campaigns[0].quests.find(entry => entry.id === "supplies")!.x,
    y: config.campaigns[0].quests.find(entry => entry.id === "supplies")!.y,
  });
});

it("grows northwest through the page handle, shifts existing waypoints, then restores the page in one undo", () => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  page.edges = [{ from: "ready", to: "supplies", waypoints: [{ x: 60, y: 44 }], route: "manual" }];
  const quest = config.campaigns[0].quests.find(entry => entry.id === "ready")!;
  const other = config.campaigns[0].quests.find(entry => entry.id === "supplies")!;
  const shift = { x: 45, y: 55 };
  useEditor.setState({ config, lang: sampleLang, projectId: null, bookTarget: { kind: "desktop" }, campaignId: "trail",
    chapterId: chapter.id, pageId: page.id, history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const store = useEditor.getState();
  store.resizePage(page.width + shift.x, page.height + shift.y, shift);
  const next = useEditor.getState();
  const updated = next.config.campaigns[0];
  expect(updated.chapters[0].pages[0]).toMatchObject({ width: page.width + shift.x, height: page.height + shift.y,
    edges: [{ waypoints: [{ x: 60 + shift.x, y: 44 + shift.y }] }] });
  expect(updated.quests.find(entry => entry.id === other.id)).toMatchObject({ x: other.x + shift.x, y: other.y + shift.y });
  expect(updated.quests.find(entry => entry.id === quest.id)).toMatchObject({ x: quest.x + shift.x, y: quest.y + shift.y });
  expect(next.history).toHaveLength(2);
  store.undo();
  expect(useEditor.getState().config).toEqual(config);
});
