import { validate } from "../../src/schema/validate";
import { edgePolyline } from "../../src/editor/edgeGeometry";
import { skinView } from "../../src/skin/vanilla-icons";
import { unzlibSync } from "fflate";
import { expect, it } from "vitest";
import { canvasOverflows } from "../../src/editor/canvasFit";
import { controlRect } from "../../src/editor/uiLayout";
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
  expect([header.getUint32(16), header.getUint32(20)]).toEqual([632, 480]);
  const compressed = header.getUint32(33);
  const pixels = unzlibSync(png.subarray(41, 41 + compressed));
  for (const [width, height] of [[480, 270], [800, 360]]) {
    const frame = controlRect({ x: 0, y: 0, width, height }, shell);
    expect(frame).toEqual({ x: 8, y: 8, width: width - 16, height: height - 16 });
    const bookFrame = controlRect(frame, book);
    expect(bookFrame).toEqual({ x: (width - 623) / 2, y: (height - 332) / 2, width: 623, height: 332 });
    expect(controlRect(bookFrame, children(book).sidebar)).toEqual({ ...bookFrame, width: 104 });
    const canvas = controlRect(bookFrame, graph);
    expect(canvas).toEqual({ x: bookFrame.x + 103, y: bookFrame.y + 23, width: 512, height: 280 });
    const pageFrame = controlRect(canvas, page);
    const edge = controlRect(pageFrame, contents.edge_0);
    expect(edge).toEqual({ x: canvas.x + 177, y: canvas.y + 80, width: 158, height: 120 });
    const start = controlRect(pageFrame, contents.action_2);
    const end = controlRect(pageFrame, contents.action_3);
    expect(start).toEqual({ x: edge.x + 19, y: edge.y + 43, width: 34, height: 34 });
    expect(end).toEqual({ x: edge.x + 95, y: edge.y + 23, width: 34, height: 34 });
    const alpha = (x: number, y: number) => pixels[(y - edge.y) * 4 * (632 * 4 + 1) + (x - edge.x) * 16 + 4];
    const points = edgePolyline(config.campaigns[0].quests, { from: "ready", to: "supplies", route: "diagonal" }, skin.id);
    expect(points).toEqual([{ x: 53, y: 60 }, { x: 92, y: 60 }, { x: 100, y: 52 }]);
    const endpoint = points.at(-1)!;
    expect(Math.hypot(endpoint.x + edge.x - end.x - 17, endpoint.y + edge.y - end.y - 17)).toBeCloseTo(17, 0);
    expect(alpha(start.x + start.width, start.y + 17)).toBe(255);
    expect(alpha(edge.x + endpoint.x - 1, edge.y + endpoint.y + 1)).toBe(255);
  }
});

it("reports only overflowing presets and parses pixel, percentage and intrinsic sizes", () => {
  expect(canvasOverflows({ width: 512, height: 200 })).toContainEqual(expect.objectContaining({ width: 1920, height: 1080, scale: 4 }));
  expect(canvasOverflows({ width: 512, height: 200 })).not.toContainEqual(expect.objectContaining({ width: 2400, height: 1080, scale: 3 }));
  expect(controlRect({ x: 0, y: 0, width: 80, height: 40 }, { size: ["fill", "default"], offset: ["0px", "100%-10px"], anchor_from: "top_left", anchor_to: "top_left" }, { width: 7, height: 9 }))
    .toEqual({ x: 0, y: 30, width: 80, height: 9 });
});

it("warns only when a preset cannot fit even at its minimum scale", () => {
  const config = loadSampleConfig();
  const fitWarnings = () => validate(config, context()).filter(issue => issue.code === "layout.canvasfit");
  expect(fitWarnings()).toHaveLength(0);
  config.campaigns[0].chapters[0].pages[0].height = 800;
  expect(fitWarnings()).toEqual([expect.objectContaining({
    severity: "warning",
    message: expect.stringContaining("1280×720 / GUI 1"),
  })]);
});
