import { expect, it } from "vitest";
import { describeResource, resourceIds, withResource } from "../../src/editor/resourceCatalog";

it("resolves bilingual names and offers the three vanilla dimensions", () => {
  const context = { locale: "zh_CN" as const, itemNames: { "sample:gem": { zh_CN: "宝石", en_US: "Gem" } } };
  expect(describeResource("item", "minecraft:oak_log", context, {})).toMatchObject({ zh_CN: "橡木原木", en_US: "Oak Log" });
  const items = resourceIds("item", context, { imported_icon: "blob:test" });
  expect(items).toContain("sample:gem");
  expect(items).not.toContain("imported_icon");
  expect(describeResource("entity", "minecraft:zombie", context, {}).icon).toBeTruthy();
  expect(describeResource("biome", "minecraft:birch_forest", context, {})).toMatchObject({ zh_CN: "桦木森林", en_US: "Birch Forest" });
  expect(resourceIds("dimension", context, {})).toEqual(["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]);
  expect(withResource({ id: "collect", type: "collect", itemId: "minecraft:stone", count: 1, consume: true }, "sample:gem", 3))
    .toEqual({ id: "collect", type: "collect", itemId: "sample:gem", count: 3, consume: true });
});

it("uses Release block renders and item textures without overriding imported art", () => {
  const context = { locale: "zh_CN" as const };
  const release = { blocks: new Set(["oak_log", "acacia_stairs"]), items: new Set(["oak_log", "allay_spawn_egg"]) };
  expect(resourceIds("item", context, {}, release)).toContain("minecraft:acacia_stairs");
  expect(resourceIds("entity", context, {}, release)).toContain("minecraft:allay");
  expect(describeResource("item", "minecraft:oak_log", context, {}, release).icon).toMatch(/editor-art\/blocks\/oak_log.png$/);
  expect(describeResource("entity", "minecraft:allay", context, {}, release).icon).toMatch(/editor-art\/items\/allay_spawn_egg.png$/);
  expect(describeResource("item", "minecraft:oak_log", context, { "minecraft:oak_log": "blob:custom" }, release).icon).toBe("blob:custom");
});

it("uses the canonical entity portrait before its spawn egg", () => {
  const context = { locale: "zh_CN" as const };
  const release = { blocks: new Set<string>(), items: new Set(["zombie_spawn_egg"]), entities: new Set(["zombie_adult"]) };
  expect(describeResource("entity", "minecraft:zombie", context, {}, release).icon).toMatch(/entities\/zombie_adult.png$/);
});
