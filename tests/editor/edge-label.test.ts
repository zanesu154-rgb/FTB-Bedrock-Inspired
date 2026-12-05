import { expect, it } from "vitest";
import { edgeLabelPoint } from "../../src/editor/edgeGeometry";

it("places labels halfway along the rendered route", () => {
  expect(edgeLabelPoint([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 18 }])).toEqual({ x: 6, y: 6 });
  expect(edgeLabelPoint([])).toBeUndefined();
});
