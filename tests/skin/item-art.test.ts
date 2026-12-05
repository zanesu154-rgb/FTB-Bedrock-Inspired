import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { editorIconUrl, vanillaTextureUrl } from "../../src/skin/itemArt";

describe("item artwork", () => {
  it("uses the game's item art in both browser views", () => {
    for (const [icon, file] of Object.entries({
      book: "book_written", wood: "planks_oak", sword: "iron_sword", fire: "blaze_powder", portal: "ender_pearl",
    })) {
      expect(editorIconUrl(icon)).toContain(`skin/vanilla/${file}.png`);
      expect(fs.existsSync(path.resolve("public/skin/vanilla", `${file}.png`))).toBe(true);
    }
    expect(vanillaTextureUrl("textures/items/experience_bottle")).toContain("experience_bottle.png");
    expect(editorIconUrl("driftwood")).toContain("skin/items/driftwood.png");
  });

  it("does not invent a url for an unknown icon", () => {
    expect(editorIconUrl("not_a_real_item")).toBeNull();
  });

  it("never puts a colon in an icon url", () => {
    expect(editorIconUrl("minecraft:book")).toContain("skin/vanilla/book_normal.png");
    expect(editorIconUrl("minecraft:book")).not.toContain(":");
    expect(editorIconUrl("minecraft:book_active")).toBeNull();
  });
});
