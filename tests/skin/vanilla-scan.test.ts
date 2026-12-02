import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scanVanillaDir } from "../../src/skin/scanVanilla";

describe("vanilla icon scan", () => {
  it("lists missing paths and does not download anything", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "tzgq-vanilla-"));
    const result = scanVanillaDir(root);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missing.some((file) => file.endsWith("item_texture.json"))).toBe(true);
      expect(result.missing.some((file) => file.endsWith("terrain_texture.json"))).toBe(true);
    }
  });
});
