import { expect, it } from "vitest";
import { defaultPageSize, pageInset, projectBook } from "../../src/editor/canvasFit";

it("centers small desktop pages and supplies device-specific page defaults", () => {
  const page = { width: 158, height: 120 };
  const book = projectBook([{ chapters: [{ pages: [page] }] }]);
  expect(book).toMatchObject({ width: 480, height: 270 });
  expect(pageInset(book, page)).toEqual({ x: 161, y: 75 });
  expect(defaultPageSize()).toEqual({ width: 480, height: 270 });
  expect(defaultPageSize({ kind: "phone" })).toEqual({ width: 360, height: 170 });
});
