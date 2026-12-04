import { expect, it } from "vitest";
import { renderNineSlice } from "../../src/editor/nineSlice";
import { controlRect } from "../../src/editor/uiLayout";
import { buildJsonUi } from "../../src/export/jsonUi";
import { buildLayouts } from "../../src/export/layout";
import { loadSampleConfig } from "../helpers";

it("slices asymmetric artwork using the physical PNG pixels and base units", () => {
  const slices = renderNineSlice([40, 32], { nineslice_size: [2, 3, 4, 5], base_size: [20, 16] }, 100, 80);
  expect(slices).toHaveLength(9);
  expect(slices[0]).toEqual({
    source: { x: 0, y: 0, width: 4, height: 6 },
    destination: { x: 0, y: 0, width: 2, height: 3 }, tile: false,
  });
  expect(slices[8]).toEqual({
    source: { x: 32, y: 22, width: 8, height: 10 },
    destination: { x: 96, y: 75, width: 4, height: 5 }, tile: false,
  });
});

it("slices a single numeric inset and tiles only the centre when requested", () => {
  const slices = renderNineSlice([16, 16], { nineslice_size: 4, base_size: [16, 16], tiled: "center" }, 34, 20);
  expect(slices.filter(({ tile }) => tile)).toEqual([{
    source: { x: 4, y: 4, width: 8, height: 8 },
    destination: { x: 4, y: 4, width: 26, height: 12 }, tile: true,
  }]);
  const narrow = renderNineSlice([16, 16], { nineslice_size: 4 }, 6, 20);
  expect(narrow.every(({ source, destination }) => source.width === destination.width)).toBe(true);
});

it("lays out the generated sidebar and honours JSON UI anchors and dimension changes", async () => {
  const { pages } = await buildLayouts(loadSampleConfig());
  const { layouts } = buildJsonUi(pages);
  const panel = layouts[`tzgq_layout_${pages[0].layoutId}`];
  if (typeof panel !== "object") throw new Error("missing panel");
  const sidebar = panel.controls!.find((group) => group.tzgq_sidebar)!.tzgq_sidebar;
  const parent = { x: 10, y: 20, width: 252, height: 198 };
  const original = controlRect(parent, sidebar);
  sidebar.size = [96, "100% - 10px"];
  expect(controlRect(parent, sidebar)).toEqual({ ...original, width: 96, height: 188 });
  expect(controlRect(parent, { size: [60, 20], anchor_from: "bottom_right", anchor_to: "bottom_right", offset: [-4, -2] }))
    .toEqual({ x: 198, y: 196, width: 60, height: 20 });
});
