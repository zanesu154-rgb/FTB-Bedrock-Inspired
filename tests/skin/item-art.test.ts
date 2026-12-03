import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ADRIFT_ICON_FILE, ADRIFT_ITEM_FILES, editorIconUrl } from "../../src/skin/itemArt";

describe("adrift item art", () => {
  it("resolves sample icons to shipped item textures", () => {
    for (const [icon, file] of Object.entries(ADRIFT_ICON_FILE)) {
      expect(ADRIFT_ITEM_FILES).toContain(file);
      expect(fs.existsSync(path.resolve("public/skin/items", file))).toBe(true);
      const url = editorIconUrl(icon);
      expect(url).toContain(`skin/items/${file}`);
      expect(url).not.toContain("tzgq");
    }
  });

  it("does not invent a url for an unknown icon", () => {
    expect(editorIconUrl("not_a_real_item")).toBeNull();
  });

  it("never puts a colon in an icon url", () => {
    expect(editorIconUrl("minecraft:book")).toContain("skin/items/book.png");
    expect(editorIconUrl("minecraft:book")).not.toContain(":");
    expect(editorIconUrl("minecraft:book_active")).toBeNull();
  });
});
