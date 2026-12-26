import { describe, expect, it } from "vitest";
import { sampleFiles } from "../../src/editor/tour/samples";
import { readPackImport } from "../../src/editor/mainPack";
import { chapters, phoneChapters } from "../../src/editor/tour/steps";
import { uiText } from "../../src/ui/siteLanguage";

describe("guided practice", () => {
  it("keeps independently replayable chapters and translates every instruction", () => {
    expect(chapters.map((c) => c.steps.length)).toEqual([6, 6, 7, 10, 7, 7, 6]);
    expect(phoneChapters.map((c) => c.steps.length)).toEqual([4, 6, 4]);
    const ids = new Set<string>();
    for (const chapter of [...chapters, ...phoneChapters]) {
      expect(uiText(chapter.title, "en_US")).not.toBe(chapter.title);
      for (const step of chapter.steps) {
        expect(ids.has(step.id)).toBe(false);
        ids.add(step.id);
        expect(uiText(step.text, "en_US")).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
  });
  it("imports the original sample item and block textures from all three archives under 200 KB", async () => {
    const files = await sampleFiles();
    expect(files.reduce((size, f) => size + f.size, 0)).toBeLessThanOrEqual(200000);
    const { catalog, usedArchives } = await readPackImport(await Promise.all(files.map((f) => f.arrayBuffer())));
    expect(usedArchives.size).toBe(3);
    for (const key of ["mosaic", "tide", "dawn"])
      for (const kind of ["item", "block"]) {
        const resource = catalog["workshop:" + key + "_" + kind];
        expect(resource.kind).toBe(kind);
        expect(resource.icon?.url).toMatch(/^data:image\/png;base64,/);
      }
  });
});
