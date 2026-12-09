import { validate } from "../../src/schema/validate";
import { edgePolyline } from "../../src/editor/edgeGeometry";
import { skinView } from "../../src/skin/vanilla-icons";
import { unzlibSync } from "fflate";
import { expect, it } from "vitest";
import { canvasOverflows } from "../../src/editor/canvasFit";
import { controlRect } from "../../src/editor/uiLayout";
import { LOCKED, ACTIVE, COMPLETE } from "../../src/export/contract";
import { edgeTexture } from "../../src/export/raster";
import { buildPackFiles } from "../../src/export/mcaddon";
import type { UiControl } from "../../src/export/jsonUi";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const children = (control: UiControl) => Object.assign({}, ...control.controls ?? []) as Record<string, UiControl>;

it("keeps the generated page and its raster endpoints at 1:1 on both GUI screens", async () => {
  const config = loadSampleConfig();
  config.campaigns[0].chapters[0].pages[0].edges = [
    { from: "ready", to: "supplies", route: "diagonal" }, { from: "ready", to: "hunter", route: "orthogonal" },
  ];
  const { lang } = context();
  const skin = skinView("adrift");
  const { built, files } = await buildPackFiles({ config, lang, skin, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const layout = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const shell = children(layout.tzgq_quest_book).tzgq_data;
  const route = built.pages.find(page => page.pageId === "route")!;
  const outer = children(shell);
  const book = outer[`tzgq_page_${route.layoutId}`];
  const wide = built.pages.find(page => page.pageId === "layout_demo")!;
  expect(outer[`tzgq_page_${wide.layoutId}`].size).toEqual(book.size);
  const graph = children(book).graph;
  const page = children(graph).page_layer;
  const contents = children(page);
  const png = files.get(`Quests_RP/${contents.edge_0.texture}.png`)!;
  const header = new DataView(png.buffer, png.byteOffset);
  const pixelWidth = header.getUint32(16);
  const pixelHeight = header.getUint32(20);
  expect([pixelWidth, pixelHeight]).toEqual([248, 76]);
  expect(contents.edge_0).toMatchObject({ offset: [45, 45], size: [62, 19], keep_ratio: false });
  expect(route.edges[0].rect).toEqual({ x: 45, y: 45, width: 62, height: 19 });
  for (const state of [LOCKED, ACTIVE, COMPLETE]) {
    const bytes = files.get(`Quests_RP/textures/tzgq/${route.edges[0].texture}_${state}.png`)!;
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([pixelWidth, pixelHeight]);
  }
  const wideEdge = wide.edges[0];
  const wideBytes = files.get(`Quests_RP/textures/tzgq/${wideEdge.texture}_locked.png`)!;
  const wideHeader = new DataView(wideBytes.buffer, wideBytes.byteOffset);
  expect(wideHeader.getUint32(16) * wideHeader.getUint32(20)).toBeLessThan(2048 * 800 / 10);
  expect(built.source).not.toContain('"rect"');
  expect(JSON.stringify(built.tree)).not.toContain('"rect"');
  const compressed = header.getUint32(33);
  const pixels = unzlibSync(png.subarray(41, 41 + compressed));
  for (const [width, height] of [[480, 270], [800, 360]]) {
    const frame = controlRect({ x: 0, y: 0, width, height }, shell);
    expect(frame).toEqual({ x: 8, y: 8, width: width - 16, height: height - 16 });
    const bookFrame = controlRect(frame, book);
    expect(bookFrame).toEqual({ x: (width - 623) / 2, y: (height - 332) / 2, width: 623, height: 332 });
    expect(controlRect(bookFrame, children(book).sidebar)).toEqual({ ...bookFrame, width: 104 });
    const canvas = controlRect(bookFrame, graph);
    expect(canvas).toEqual({ x: bookFrame.x + 104, y: bookFrame.y + 24, width: 510, height: 278 });
    const pageFrame = controlRect(canvas, page);
    const edge = controlRect(pageFrame, contents.edge_0);
    expect(pageFrame).toEqual({ x: canvas.x + 176, y: canvas.y + 79, width: 158, height: 120 });
    expect(edge).toEqual({ x: pageFrame.x + 45, y: pageFrame.y + 45, width: 62, height: 19 });
    const start = controlRect(pageFrame, contents.action_2);
    const end = controlRect(pageFrame, contents.action_3);
    expect(start).toEqual({ x: pageFrame.x + 19, y: pageFrame.y + 43, width: 34, height: 34 });
    expect(end).toEqual({ x: pageFrame.x + 95, y: pageFrame.y + 23, width: 34, height: 34 });
    const alpha = (x: number, y: number) => pixels[(y - edge.y) * 4 * (pixelWidth * 4 + 1) + (x - edge.x) * 16 + 4];
    const points = edgePolyline(config.campaigns[0].quests, { from: "ready", to: "supplies", route: "diagonal" }, skin.id);
    expect(points.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }))).toEqual([{ x: 49, y: 60 }, { x: 92, y: 60 }, { x: 103, y: 49 }]);
    const endpoint = points.at(-1)!;
    expect(Math.hypot(endpoint.x + pageFrame.x - end.x - 17, endpoint.y + pageFrame.y - end.y - 17)).toBeCloseTo(13, 0);
    expect(alpha(start.x + start.width, start.y + 17)).toBe(255);
    expect(alpha(pageFrame.x + Math.round(endpoint.x) - 1, pageFrame.y + Math.round(endpoint.y) + 1)).toBe(255);
  }
});

it("reports only overflowing presets and parses pixel, percentage and intrinsic sizes", () => {
  expect(canvasOverflows({ width: 512, height: 200 })).toContainEqual(expect.objectContaining({ width: 1920, height: 1080, scale: 4 }));
  expect(canvasOverflows({ width: 512, height: 200 })).not.toContainEqual(expect.objectContaining({ width: 2400, height: 1080, scale: 3 }));
  expect(controlRect({ x: 0, y: 0, width: 80, height: 40 }, { size: ["fill", "default"], offset: ["0px", "100%-10px"], anchor_from: "top_left", anchor_to: "top_left" }, { width: 7, height: 9 }))
    .toEqual({ x: 0, y: 30, width: 80, height: 9 });
});

it("never warns for tall pages, wide pages or long chapter lists, which all scroll", () => {
  const config = loadSampleConfig();
  const fitWarnings = () => validate(config, context()).filter(issue => issue.code === "layout.canvasfit");
  expect(fitWarnings()).toHaveLength(0);
  config.campaigns[0].chapters[0].pages[0].height = 800;
  expect(fitWarnings()).toHaveLength(0);
  config.campaigns[0].chapters[0].pages[0].width = 1200;
  expect(fitWarnings()).toHaveLength(0);
  const campaign = config.campaigns[0];
  const template = campaign.chapters[0];
  for (let i = 0; i < 40; i++) {
    campaign.chapters.push({ ...template, id: `extra${i}`, order: 100 + i, pages: [{ id: `p${i}`, width: 120, height: 80 }] });
  }
  // Chapter lists longer than SIDEBAR_MAX_ROWS scroll instead of growing the book,
  // so even 40 extra chapters fit every preset.
  expect(fitWarnings()).toHaveLength(0);
});


it("exports a transparent 1×1 crop for an empty polyline", () => {
  const texture = edgeTexture(512, 200, [], "locked", true);
  expect(texture).toMatchObject({ x: 0, y: 0, width: .25, height: .25, pixelWidth: 1, pixelHeight: 1 });
});
