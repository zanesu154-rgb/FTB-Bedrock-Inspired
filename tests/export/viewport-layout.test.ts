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
  const { lang } = context();
  const skin = skinView("adrift");
  const { built, files } = await buildPackFiles({ config, lang, skin, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const layout = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const shell = children(layout.tzgq_quest_book).tzgq_data;
  const route = built.pages.find(page => page.pageId === "route")!;
  const outer = children(shell);
  const graph = children(outer[`tzgq_page_${route.layoutId}`]).graph;
  const page = children(graph).page_layer;
  const contents = children(page);
  const png = files.get(`Quests_RP/${contents.edge_0.texture}.png`)!;
  const header = new DataView(png.buffer, png.byteOffset);
  expect([header.getUint32(16), header.getUint32(20)]).toEqual([632, 480]);
  const compressed = header.getUint32(33);
  const pixels = unzlibSync(png.subarray(41, 41 + compressed));
  for (const [width, height, sidebarWidth, canvasWidth] of [[480, 270, 124, 333], [800, 360, 204, 573]]) {
    const frame = controlRect({ x: 0, y: 0, width, height }, shell);
    expect(frame).toEqual({ x: 8, y: 8, width: width - 16, height: height - 16 });
    expect(controlRect(frame, outer.sidebar)).toEqual({ x: 8, y: 8, width: sidebarWidth, height: height - 16 });
    const canvas = controlRect(frame, graph);
    expect(canvas).toEqual({ x: 7 + sidebarWidth, y: 31, width: canvasWidth, height: height - 73 });
    const pageFrame = controlRect(canvas, page);
    const edge = controlRect(pageFrame, contents.edge_0);
    expect(edge).toEqual({ x: canvas.x, y: canvas.y, width: 158, height: 120 });
    const start = controlRect(pageFrame, contents.action_2);
    const end = controlRect(pageFrame, contents.action_3);
    expect(start).toEqual({ x: canvas.x + 19, y: canvas.y + 43, width: 34, height: 34 });
    expect(end).toEqual({ x: canvas.x + 95, y: canvas.y + 23, width: 34, height: 34 });
    const alpha = (x: number, y: number) => pixels[(y - edge.y) * 4 * (632 * 4 + 1) + (x - edge.x) * 16 + 4];
    const startX = start.x + start.width;
    const startY = start.y + start.height / 2;
    const endX = end.x + end.width / 2;
    const endY = end.y + end.height;
    const edgeGeometry = { from: "ready", to: "supplies" };
    const points = edgePolyline(config.campaigns[0].quests, edgeGeometry, skin.id);
    expect(points[0]).toEqual({ x: startX - edge.x, y: startY - edge.y });
    expect(points.at(-1)).toEqual({ x: endX - edge.x, y: endY - edge.y });
    expect([alpha(startX, startY), alpha(endX, endY)]).toEqual([255, 255]);
  }
});

it("reports only overflowing presets and parses pixel, percentage and intrinsic sizes", () => {
  expect(canvasOverflows({ width: 512, height: 200 })).toContainEqual(expect.objectContaining({ width: 1920, height: 1080, scale: 4 }));
  expect(canvasOverflows({ width: 512, height: 200 })).not.toContainEqual(expect.objectContaining({ width: 2400, height: 1080, scale: 3 }));
  expect(controlRect({ x: 0, y: 0, width: 80, height: 40 }, { size: ["fill", "default"], offset: ["0px", "100%-10px"], anchor_from: "top_left", anchor_to: "top_left" }, { width: 7, height: 9 }))
    .toEqual({ x: 0, y: 30, width: 80, height: 9 });
});
