import { expect, it } from "vitest";
import { resizePageBounds } from "../../src/editor/editGeometry";

const page = { width: 225, height: 117 };
const nodes = { left: 30, top: 25, right: 195, bottom: 95 };

it("limits phone width from either side", () => {
  expect(resizePageBounds(page, { x: -1, y: 0 }, { x: -200, y: 0 }, nodes, 300))
    .toEqual({ x: -75, y: 0, width: 300, height: 117, limited: true });
  expect(resizePageBounds(page, { x: 1, y: 0 }, { x: 200, y: 0 }, nodes, 300))
    .toEqual({ x: 0, y: 0, width: 300, height: 117, limited: true });
});

it("keeps the complete node frames inside the page when shrinking on any side", () => {
  expect(resizePageBounds(page, { x: -1, y: -1 }, { x: 100, y: 100 }, nodes))
    .toEqual({ x: 30, y: 25, width: 195, height: 92, limited: true });
  expect(resizePageBounds(page, { x: 1, y: 1 }, { x: -100, y: -100 }, nodes))
    .toEqual({ x: 0, y: 0, width: 195, height: 95, limited: true });
});
