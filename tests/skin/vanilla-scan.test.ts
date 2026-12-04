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
  it("links local Bedrock name keys to mapped items, entities and biomes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "tzgq-vanilla-names-"));
    try {
      for (const dir of ["textures/items", "textures/blocks", "texts"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "item_texture.json"), '{"texture_data":{"apple":{"textures":"textures/items/apple"}}}');
      fs.writeFileSync(path.join(root, "terrain_texture.json"), "{}");
      fs.writeFileSync(path.join(root, "texts/en_US.lang"), "item.apple.name=Apple\nentity.zombie.name=Zombie\nbiome.netherWastes.name=Nether Wastes\n");
      fs.writeFileSync(path.join(root, "texts/zh_CN.lang"), "item.apple.name=苹果\nentity.zombie.name=僵尸\nbiome.netherWastes.name=下界荒地\n");
      const result = scanVanillaDir(root);
      expect(result.ok && result.names).toMatchObject({
        "item/minecraft:apple": { key: "item.apple.name", zh_CN: "苹果" },
        "entity/minecraft:zombie": { key: "entity.zombie.name", zh_CN: "僵尸" },
        "biome/minecraft:nether_wastes": { key: "biome.netherWastes.name", zh_CN: "下界荒地" },
      });
    } finally {
      fs.rmSync(root, { force: true, recursive: true });
    }
  });
});
