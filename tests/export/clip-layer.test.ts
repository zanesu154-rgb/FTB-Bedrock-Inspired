import { expect, it } from "vitest";
import { clipLayer } from "../../src/export/clipLayer";
import type { PageBackground } from "../../src/export/background";

const view = { width: 100, height: 80 };
const bg: PageBackground = {
  assetId: "sky", texture: "textures/tzgq/bg/sky", pixels: [200, 160],
  opacity: 1, scroll: "scroll", fit: "stretch",
};

it.each([
  [-10, 0, [0, 0], [90, 80], [20, 0], [180, 160]],
  [10, 0, [10, 0], [90, 80], [0, 0], [180, 160]],
  [0, -20, [0, 0], [100, 60], [0, 40], [200, 120]],
  [0, 20, [0, 20], [100, 60], [0, 0], [200, 120]],
] as const)("clips stretch at (%i, %i) without rescaling", (x, y, offset, size, uv, uv_size) => {
  expect(clipLayer({ ...bg, placement: { ...view, x, y } }, view, view)).toEqual([{ offset, size, uv, uv_size }]);
});

it("crops cover before clipping and restores hidden pixels when page bounds grow", () => {
  const layer: PageBackground = { ...bg, fit: "cover", pixels: [200, 100], placement: { x: 25, y: 30, width: 100, height: 100 } };
  expect(clipLayer(layer, view, view)).toEqual([{ offset: [25, 30], size: [75, 50], uv: [50, 0], uv_size: [75, 50] }]);
  expect(clipLayer(layer, { width: 125, height: 130 }, view)).toEqual([{ offset: [25, 30], size: [100, 100], uv: [50, 0], uv_size: [100, 100] }]);
});

it("uses viewport width for default scrolling placement and source dimensions for original fit", () => {
  const page = { width: 300, height: 400 };
  expect(clipLayer(bg, page, view)).toEqual([{ offset: [0, 0], size: [100, 80] }]);
  expect(clipLayer({ ...bg, fit: "original" }, page, view)).toEqual([{ offset: [0, 0], size: [200, 160] }]);
  expect(clipLayer({ ...bg, fit: "original", scroll: "fixed" }, view, view))
    .toEqual([{ offset: [0, 0], size: [100, 80], uv: [0, 0], uv_size: [100, 80] }]);
});

it.each([[-100, 0], [101, 0], [0, -81], [0, 80]])("omits outside or touching layers at (%i, %i)", (x, y) => {
  expect(clipLayer({ ...bg, placement: { ...view, x, y } }, view, view)).toEqual([]);
});

it("preserves tile phase and bounds the control count even for thousands of tiles", () => {
  const layer: PageBackground = { ...bg, fit: "tile", pixels: [4, 2], placement: { x: -9, y: -3, width: 2000, height: 3000 } };
  expect(clipLayer(layer, view, view)).toEqual([
    { offset: [0, 0], size: [3, 1], uv: [1, 1], uv_size: [3, 1] },
    { offset: [3, 0], size: [97, 1], uv: [0, 1], uv_size: [4, 1], tiled: true },
    { offset: [0, 1], size: [3, 79], uv: [1, 0], uv_size: [3, 2], tiled: true },
    { offset: [3, 1], size: [97, 79], tiled: true },
  ]);
  expect(clipLayer(layer, { width: 2, height: 1 }, view)).toEqual([
    { offset: [0, 0], size: [2, 1], uv: [1, 1], uv_size: [2, 1] },
  ]);
});
