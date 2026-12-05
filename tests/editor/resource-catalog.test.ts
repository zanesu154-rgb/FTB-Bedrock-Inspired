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
