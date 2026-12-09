import { expect, it } from "vitest";
import { DESKTOP_MAX_CANVAS, PHONE_CANVAS, projectBook, visibleCanvasGuide } from "../../src/editor/canvasFit";
import { validate } from "../../src/schema/validate";
import { context } from "../helpers";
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
  expect(resized.width).toBe(Math.ceil(x + margin));
  expect(next.config.campaigns[0].quests.find(entry => entry.id === quest.id)).toMatchObject({ x, y });
  expect(next.history).toHaveLength(2);
  store.undo();
  expect(useEditor.getState().config).toEqual(config);
});

const guideCases = [
  ["desktop", { kind: "desktop" } as const, "prototype" as const],
  ["phone", { kind: "phone" } as const, "prototype" as const],
  ["phone-btb", { kind: "phone" } as const, "btb" as const],
  ["custom", { kind: "custom", width: 400, height: 220 } as const, "prototype" as const],
] as const;

function smallPages(target: (typeof guideCases)[number][1], skin: (typeof guideCases)[number][2]) {
  const config = loadSampleConfig();
  for (const campaign of config.campaigns) for (const chapter of campaign.chapters) {
    for (const entry of chapter.pages) Object.assign(entry, { width: 120, height: 80 });
  }
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  const quest = config.campaigns[0].quests.find(entry => entry.id === "ready")!;
  useEditor.setState({ config, lang: sampleLang, projectId: null, bookTarget: target, campaignId: "trail",
    chapterId: chapter.id, pageId: page.id, history: [{ config, lang: sampleLang }], historyIndex: 0, skinId: skin,
    placementMessage: "" });
  return { config, quest };
}

it.each(guideCases)("dragging past the %s guide width snaps the node back", (_name, target, skin) => {
  const { config, quest } = smallPages(target, skin);
  const before = visibleCanvasGuide(target, skin);
  if (target.kind === "phone" && skin === "prototype") expect(before.width).toBe(358);
  if (target.kind === "phone" && skin === "btb") expect(before.width).toBe(354);
  if (target.kind === "desktop") expect(before).toMatchObject({ x: 0, y: 0, width: DESKTOP_MAX_CANVAS.width - 2, height: DESKTOP_MAX_CANVAS.height - 2 });
  const store = useEditor.getState();
  store.setDragPreview({ kind: "nodes", positions: { [quest.id]: { x: 2000, y: quest.y } },
    delta: { x: 2000 - quest.x, y: 0 }, pointer: { x: 2000, y: quest.y } });
  store.finishDrag();
  const next = useEditor.getState();
  expect(next.config).toBe(config);
  expect(next.history).toHaveLength(1);
  expect(next.dragPreview).toBeNull();
  expect(next.placementMessage).toContain(String(before.width));
  expect(visibleCanvasGuide(target, skin)).toEqual(before);
});

it.each(guideCases)("dragging below the %s canvas grows the page and moves only the bottom guide", (_name, target, skin) => {
  const { quest } = smallPages(target, skin);
  const before = visibleCanvasGuide(target, skin);
  const store = useEditor.getState();
  store.setDragPreview({ kind: "nodes", positions: { [quest.id]: { x: quest.x, y: 1500 } },
    delta: { x: 0, y: 1500 - quest.y }, pointer: { x: quest.x, y: 1500 } });
  store.finishDrag();
  const next = useEditor.getState();
  const resized = next.config.campaigns[0].chapters[0].pages[0];
  expect(resized.height).toBeGreaterThan(before.height);
  expect(next.config.campaigns[0].quests.find(entry => entry.id === quest.id)).toMatchObject({ x: quest.x, y: 1500 });
  // Pages scroll vertically: the side lines stay, the bottom line follows the page.
  expect(visibleCanvasGuide(target, skin)).toEqual(before);
  expect(visibleCanvasGuide(target, skin, resized)).toEqual({ ...before, height: resized.height });
  const book = projectBook(next.config.campaigns, target);
  if (target.kind === "phone") expect(book).toMatchObject(PHONE_CANVAS);
  if (target.kind === "custom") expect(book).toMatchObject({ width: 400, height: 220 });
  const issues = validate(next.config, { ...context(), bookTarget: target, skin: { ...context().skin, id: skin } });
  const canvasIssues = issues.filter(issue => issue.code === "layout.canvas" && issue.loc?.pageId === resized.id);
  expect(canvasIssues.map(issue => issue.message)).toEqual([]);
});

it("still lets a page that was already wider than the guide be edited", () => {
  const { config, quest } = smallPages({ kind: "phone" }, "prototype");
  const wide = config.campaigns[0].quests.find(entry => entry.id === "supplies")!;
  wide.x = 600;
  useEditor.setState({ config, history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const store = useEditor.getState();
  store.setDragPreview({ kind: "nodes", positions: { [quest.id]: { x: quest.x + 10, y: quest.y } },
    delta: { x: 10, y: 0 }, pointer: { x: quest.x + 10, y: quest.y } });
  store.finishDrag();
  expect(useEditor.getState().history).toHaveLength(2);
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
