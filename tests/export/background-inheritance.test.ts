import { expect, it } from "vitest";
import {
  backgroundTotalBytes, effectiveLayers, layerSource, localLayers, usedBackgroundIds,
} from "../../src/export/background";
import type { BackgroundLayer } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { minimal, withLang } from "../helpers";

function image(id: string, visible = true): BackgroundLayer {
  return { id, assetId: id, fileName: id + ".png", visible, aboveGraph: false };
}

it("resolves the entire nearest list dynamically without merging or mutating parents", () => {
  const book = minimal();
  const chapter = book.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  book.backgroundLayers = [image("first"), image("second")];
  expect(layerSource(book, chapter, page)).toBe("book");
  expect(effectiveLayers(book, chapter, page)).toEqual(book.backgroundLayers);
  expect(localLayers(page)).toBeUndefined();
  chapter.backgroundLayers = [image("hidden", false)];
  expect(layerSource(book, chapter, page)).toBe("chapter");
  expect(effectiveLayers(book, chapter, page)).toEqual([image("hidden", false)]);
  page.backgroundLayers = [];
  expect(layerSource(book, chapter, page)).toBe("page");
  expect(effectiveLayers(book, chapter, page)).toEqual([]);
  page.backgroundLayers = [image("page")];
  expect(effectiveLayers(book, chapter, page)).toEqual([image("page")]);
  expect(effectiveLayers(book, chapter)).toEqual([image("hidden", false)]);
  delete page.backgroundLayers;
  chapter.backgroundLayers = [];
  expect(effectiveLayers(book, chapter, page)).toEqual([]);
  delete chapter.backgroundLayers;
  expect(effectiveLayers(book, chapter, page)).toEqual([image("first"), image("second")]);
});

it("preserves legacy defaults, explicit clearing and the precedence of new lists at all levels", () => {
  const book = minimal();
  const chapter = book.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  book.background = { assetId: "old" };
  expect(effectiveLayers(book)).toEqual([{
    assetId: "old", id: "legacy", visible: true, aboveGraph: false, opacity: 0.6, fit: "cover", scroll: "fixed",
  }]);
  chapter.background = null;
  expect(layerSource(book, chapter, page)).toBe("chapter");
  expect(effectiveLayers(book, chapter, page)).toEqual([]);
  chapter.backgroundLayers = [image("chapter")];
  page.background = { assetId: "local", opacity: 0.2, scroll: "scroll", placement: { x: -3, y: 2, width: 8, height: 9 } };
  expect(effectiveLayers(book, chapter, page)).toMatchObject([page.background]);
  page.background = null;
  expect(layerSource(book, chapter, page)).toBe("page");
  expect(effectiveLayers(book, chapter, page)).toEqual([]);
  book.backgroundLayers = [];
  page.background = { assetId: "obsolete" };
  page.backgroundLayers = [];
  expect(usedBackgroundIds(book)).toEqual(["chapter"]);
  expect(effectiveLayers(book)).toEqual([]);
});

it("checks even overridden and hidden references once per owner, and counts equal PNG bytes only once", () => {
  const book = minimal();
  const chapter = book.campaigns[0].chapters[0];
  book.backgroundLayers = [image("a", false)];
  chapter.backgroundLayers = [image("b")];
  chapter.pages[0].backgroundLayers = [image("c", false)];
  chapter.pages.push({ id: "other", width: 200, height: 200 });
  expect(usedBackgroundIds(book)).toEqual(["a", "b", "c"]);
  const bytes = new Uint8Array([1, 2, 3]);
  expect(backgroundTotalBytes(book, { a: bytes, b: bytes.slice(), unused: bytes }, "c", new Uint8Array([4]))).toBe(4);
  const issues = validate(book, { ...withLang(book), backgrounds: new Map([["b", bytes]]) })
    .filter(issue => issue.code.startsWith("background."));
  expect(issues).toMatchObject([
    { code: "background.missing", message: expect.stringContaining("a.png"), loc: { field: "background" } },
    { code: "background.invalid", message: expect.stringContaining("trail/start/b/b.png"), loc: { chapterId: "start" } },
    { code: "background.missing", message: expect.stringContaining("trail/start/route/c/c.png"), loc: { pageId: "route" } },
  ]);
});
