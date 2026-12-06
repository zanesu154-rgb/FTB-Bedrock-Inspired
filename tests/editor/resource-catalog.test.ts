import { isTechnicalEntity } from "../../src/editor/officialCatalog";
import { expect, it } from "vitest";
import { describeResource, resourceIds, technicalResource, withResource } from "../../src/editor/resourceCatalog";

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


it("uses the official identifiers, keeps entity and item catalogs separate, and allows technical visibility overrides", () => {
  const context = { locale: "zh_CN" as const };
  const items = resourceIds("item", context, {});
  expect(items).toContain("minecraft:acacia_planks");
  expect(items).not.toContain("minecraft:axolotl_color_blue");
  expect(items).not.toContain("minecraft:zombie");
  const entities = resourceIds("entity", context, {});
  expect(entities).not.toContain("minecraft:oak_planks");
  expect(new Set(entities).size).toBe(entities.length);
  expect(technicalResource("entity", "minecraft:area_effect_cloud", {}, {})).toBe(true);
  expect(technicalResource("entity", "minecraft:zombie", {}, {})).toBe(false);
  expect(technicalResource("entity", "minecraft:zombie", {}, { "minecraft:zombie": false })).toBe(true);
  expect(technicalResource("item", "minecraft:lit_furnace", {}, {})).toBe(true);
  expect(describeResource("item", "minecraft:acacia_planks", context, {})).toMatchObject({ en_US: "Acacia Planks" });
});

it("preserves Release art when a fallback claims the same identifier", () => {
  const release = { blocks: new Set(["oak_planks"]), items: new Set(["oak_planks"] as const),
    sources: { "blocks/oak_planks": "official-render", "items/oak_planks": "release" } as const };
  expect(describeResource("item", "minecraft:oak_planks", { locale: "en_US" }, {}, release).icon)
    .toMatch(/editor-art\/items\/oak_planks.png$/);
});

it("recognizes technical entity signals independently", () => {
  const health = { "minecraft:health": { value: 12 } };
  expect(isTechnicalEntity([health])).toBe(false);
  expect(isTechnicalEntity([{}])).toBe(true);
  expect(isTechnicalEntity([{ "minecraft:projectile": {} }, health])).toBe(true);
  expect(isTechnicalEntity([{ ...health, "minecraft:collision_box": { width: 0 } }])).toBe(false);
});

it("shows the current villager IDs and keeps legacy and technical entities collapsed", () => {
  for (const id of ["villager", "zombie_villager", "agent", "npc"]) {
    expect(technicalResource("entity", `minecraft:${id}`, {}, {})).toBe(true);
  }
  for (const [id, zh_CN] of [["villager_v2", "村民"], ["zombie_villager_v2", "僵尸村民"]]) {
    expect(technicalResource("entity", `minecraft:${id}`, {}, {})).toBe(false);
    expect(describeResource("entity", `minecraft:${id}`, { locale: "zh_CN" }, {})).toMatchObject({ zh_CN });
  }
});
