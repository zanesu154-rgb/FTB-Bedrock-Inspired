import { isTechnicalEntity } from "../../src/editor/officialCatalog";
import { expect, it } from "vitest";
import { allowedTarget, targetFamilies, describeResource, resourceIds, technicalResource, withResource } from "../../src/editor/resourceCatalog";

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

it("localizes spawn eggs and keeps the Ender Dragon egg selectable without artwork", () => {
  const context = { locale: "zh_CN" as const };
  const ids = resourceIds("item", context, {});
  for (const [id, zh_CN, en_US] of [
    ["ender_dragon", "末影龙生成蛋", "Ender Dragon Spawn Egg"],
    ["villager", "村民生成蛋", "Villager Spawn Egg"],
    ["frostbite", "极寒之噬生成蛋", "Frostbite Spawn Egg"],
  ]) {
    const egg = `minecraft:${id}_spawn_egg`;
    expect(ids).toContain(egg);
    expect(technicalResource("item", egg, {}, {})).toBe(false);
    expect(describeResource("item", egg, context, {})).toMatchObject({ zh_CN, en_US });
  }
});

it("prefers the shared villager portrait over a generated egg and uses items for non-living entities", () => {
  const context = { locale: "zh_CN" as const };
  const art = { blocks: new Set<string>(), items: new Set(["oak_boat", "experience_bottle"]),
    entities: new Set(["villager_v2", "villager_plains", "zombie_villager_adult_plains"]),
    sources: { "entities/villager_v2": "spawn-egg" as const } };
  expect(describeResource("entity", "minecraft:villager_v2", context, {}, art).icon).toMatch(/villager_plains.png$/);
  expect(describeResource("entity", "minecraft:zombie_villager_v2", context, {}, art).icon).toMatch(/zombie_villager_adult_plains.png$/);
  const ids = resourceIds("entity", context, {}, art);
  expect(ids).not.toContain("minecraft:villager");
  expect(ids).not.toContain("minecraft:zombie_villager");
  expect(describeResource("entity", "minecraft:boat", context, {}, art).icon).toMatch(/items\/oak_boat.png$/);
  expect(describeResource("entity", "minecraft:xp_bottle", context, {}, art).icon).toMatch(/items\/experience_bottle.png$/);
});

it("hides education and internal items by default", () => {
  for (const id of ["element_4", "hard_blue_stained_glass_pane", "lab_table", "compound_creator", "material_reducer",
    "chemical_heat", "colored_torch_blue", "underwater_torch", "disc_press", "unknown", "air"]) {
    expect(technicalResource("item", `minecraft:${id}`, {}, {}), id).toBe(true);
  }
});

it("restricts placement and interaction choices without restricting general resource pickers", () => {
  expect(allowedTarget("place_block", "minecraft:blaze_powder", {})).toBe(false);
  expect(allowedTarget("place_block", "minecraft:air", {})).toBe(false);
  expect(allowedTarget("place_block", "minecraft:stone", {})).toBe(true);
  expect(allowedTarget("interact_entity", "minecraft:blaze", {})).toBe(false);
  expect(allowedTarget("interact_entity", "minecraft:hoglin", {})).toBe(true);
  expect(allowedTarget(undefined, "minecraft:blaze_powder", {})).toBe(true);
  expect(allowedTarget(undefined, "minecraft:blaze", {})).toBe(true);
  expect(targetFamilies("place_block", [{ id: "ores", name: { en_US: "Ore", zh_CN: "矿石" },
    kinds: ["block"], members: ["minecraft:redstone_ore", "minecraft:lit_redstone_ore"] }], {})[0].members)
    .toEqual(["minecraft:redstone_ore"]);
});
