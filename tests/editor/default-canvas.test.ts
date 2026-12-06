import { expect, it } from "vitest";
import { defaultPageSize, pageInset, projectBook } from "../../src/editor/canvasFit";
import { canvasContentBounds } from "../../src/editor/geometry";

it("centers small desktop pages and supplies device-specific page defaults", () => {
  const page = { width: 158, height: 120 };
  const book = projectBook([{ chapters: [{ pages: [page] }] }]);
  expect(book).toMatchObject({ width: 480, height: 270 });
  expect(pageInset(book, page)).toEqual({ x: 161, y: 75 });
  expect(defaultPageSize()).toEqual({ width: 480, height: 270 });
  expect(defaultPageSize({ kind: "phone" })).toEqual({ width: 360, height: 170 });
});

it("leaves 24 units around the union of the page and overflowing node frames", () => {
  expect(canvasContentBounds({ width: 360, height: 170 }, [{ x: 370, y: 240 }, { x: 8, y: 15 }]))
    .toEqual({ left: -33, top: -26, right: 411, bottom: 281 });
});
