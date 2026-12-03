import JSZip from "jszip";
import { expect, it } from "vitest";
import { edgePolyline } from "../../src/editor/edgeGeometry";
import { LOCKED } from "../../src/export/contract";
import { buildLayouts } from "../../src/export/layout";
import { buildPack } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { EDGE_COLORS, rasterPolyline } from "../../src/export/raster";
import { pageEdges } from "../../src/schema/edges";
import { sampleLang } from "../../src/schema/sample";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("exports layout_demo and rasterizes the same edge point lists drawn by the editor", async () => {
  const config = loadSampleConfig();
  const quests = config.campaigns[0].quests.filter((node) => node.pageId === "layout_demo");
  expect(quests).toHaveLength(23);
  expect(quests.filter(({ deps }) => deps.length === 0)).toHaveLength(3);
  expect(quests.every(({ shape }) => shape === "circle")).toBe(true);
  const edges = pageEdges(config, "trail", "start", "layout_demo");
  expect(edges.filter(({ from }) => from === "demo_1_6").map(({ to }) => to))
    .toEqual(["demo_1_7", "demo_up", "demo_down"]);

  const { bytes } = await buildPack({
    config, lang: sampleLang, skin: skinView("adrift"), identity: newIdentity(),
    template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const { pages } = await buildLayouts(config);
  const page = pages.find(({ pageId }) => pageId === "layout_demo")!;
  const zip = await JSZip.loadAsync(bytes);
  for (const [index, edge] of edges.entries()) {
    const points = edgePolyline(quests, edge);
    expect(points).toHaveLength(2);
    const expected = encodePNG(rasterPolyline(page.width, page.height, points, EDGE_COLORS[LOCKED]), page.width, page.height);
    const path = `Quests_RP/textures/tzgq/${page.edges[index].texture}_${LOCKED}.png`;
    expect(await zip.file(path)!.async("uint8array")).toEqual(expected);
  }
});
