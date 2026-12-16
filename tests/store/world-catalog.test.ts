import { readFileSync } from "node:fs";
import { conditionIconItem } from "../../src/schema/conditionArt";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { importedNames, mergePackResources, readPackImport, type PackCatalog } from "../../src/editor/mainPack";
import { packRemovalReferences, removePack } from "../../src/editor/packReferences";
import { describeResource, resourceIds } from "../../src/editor/resourceCatalog";
import { validate } from "../../src/schema/validate";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const uuid = "11111111-1111-4111-8111-111111111111";
async function sample() {
  const zip = new JSZip();
  zip.file("BP/manifest.json", JSON.stringify({ header: { uuid, version: [1, 2, 3], name: "Worlds" } }));
  for (const [folder, kind, identifier] of [["biomes", "biome", "ms:grove"], ["dimension", "dimension", "ms:ignored"], ["dimensions", "dimension", "ms:unused"]]) {
    zip.file("BP/" + folder + "/test.json", JSON.stringify({ ["minecraft:" + kind]: { description: { identifier } } }));
  }
  zip.file("BP/scripts/main.js", `
    const GROVE = "ms:grove";
    event.dimensionRegistry.registerCustomDimension("ms:inner_world");
    event.dimensionRegistry.registerCustomDimension(GROVE);
  `);
  zip.file("RP/texts/zh_CN.lang", "biome.ms:grove.name=树丛\ndimension.ms:inner_world=内世界");
  zip.file("RP/texts/en_US.lang", "biome.ms:grove=Grove\ndimension.ms:inner_world.name=Inner World");
  const { catalogs } = await readPackImport([await zip.generateAsync({ type: "uint8array" })]);
  return catalogs.get(0)!;
}

it("imports only registered dimensions and biomes into separate typed picker groups", async () => {
  const resources = await sample();
  const ctx = { ...context(), locale: "zh_CN" as const, itemNames: importedNames(resources) };
  expect(Object.keys(resources).sort()).toEqual(["biome:ms:grove", "dimension:ms:grove", "dimension:ms:inner_world"]);
  expect(resourceIds("item", ctx, {})).not.toContain("biome:ms:grove");
  expect(resourceIds("dimension", ctx, {})).toEqual(expect.arrayContaining(["minecraft:nether", "ms:grove", "ms:inner_world"]));
  expect(resourceIds("biome", ctx, {})).toContain("ms:grove");
  expect(describeResource("biome", "ms:grove", ctx, {})).toMatchObject({ zh_CN: "树丛", en_US: "Grove" });
  expect(describeResource("dimension", "ms:inner_world", ctx, {})).toMatchObject({ zh_CN: "内世界", en_US: "Inner World" });
  expect(describeResource("dimension", "ms:grove", ctx, {})).toMatchObject({ zh_CN: "ms:grove" });
});

it("checks every location field on removal and respects the dependency switch even for filters alone", async () => {
  const resources = await sample();
  const config = loadSampleConfig(), quest = config.campaigns[0].quests[0];
  const area = { dimensionId: "ms:inner_world", min: [0, 0, 0], max: [10, 10, 10] } as const;
  quest.conditions = [
    { type: "reach_dimension", id: "d", dimensionId: area.dimensionId },
    { type: "reach_biome", id: "b", biomeId: "ms:grove" },
    { type: "reach_area", id: "a", ...area, min: [...area.min], max: [...area.max] },
    { type: "kill", id: "k", entityId: "minecraft:zombie", count: 1,
      when: { biome: ["ms:grove"], dimension: area.dimensionId, area: { ...area, min: [...area.min], max: [...area.max] } } },
  ];
  const catalog: PackCatalog = { packs: [{ id: "base", kind: "main", name: "Worlds", resources, importedAt: 1, structures: {} }], legacyAddons: [], removedIds: [] };
  expect(packRemovalReferences(config, catalog, "base").map(ref => ref.loc.field)).toEqual([
    "conditions.0.dimensionId", "conditions.1.biomeId", "conditions.2.dimensionId", "conditions.3.when.biome.0",
    "conditions.3.when.dimension", "conditions.3.when.area.dimensionId",
  ]);
  const key = "biome:ms:grove";
  catalog.packs.push({ ...catalog.packs[0], kind: "addon", id: "extra", resources: { [key]: { ...resources[key], names: { en_US: "Extra" } } } });
  expect(mergePackResources(catalog.packs)[key].names.en_US).toBe("Extra");
  expect(packRemovalReferences(config, catalog, "extra")).toEqual([]);
  expect(mergePackResources(removePack(catalog, "extra").packs)[key].names.en_US).toBe("Grove");
  const ctx = context({ itemNames: importedNames(resources) });
  expect(validate(config, ctx).filter(issue => issue.code === "world.unknown")).toEqual([]);
  quest.conditions = quest.conditions.slice(-1);
  const input = { config, ...ctx, importedResources: resources, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame, confirmOverLimit: true };
  for (const includeMainPackDependencies of [false, true]) {
    const hints = validate(config, { ...ctx, includeMainPackDependencies }).filter(issue => issue.code === "world.provider");
    expect(hints).toHaveLength(includeMainPackDependencies ? 0 : 1);
    if (!includeMainPackDependencies) expect(hints[0]).toMatchObject({
      severity: "info", message: "已引用主包中的群系或维度，请确认世界中已安装该主包",
    });
    const result = await buildPackFiles({ ...input, includeMainPackDependencies });
    expect(result.packDependencies.map(pack => pack.uuid)).toEqual([uuid]);
    const manifest = JSON.parse(new TextDecoder().decode(result.files.get("Quests_BP/manifest.json")));
    expect(manifest.dependencies.filter((dep: { uuid?: string }) => dep.uuid === uuid))
      .toEqual(includeMainPackDependencies ? [{ uuid, version: [1, 2, 3] }] : []);
  }
});

it("shows only a hint for unresolved dimensions and unlisted biomes", () => {
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].conditions = [
    { type: "reach_dimension", id: "d", dimensionId: "ms:upper_realm" },
    { type: "reach_biome", id: "b", biomeId: "ms:other" },
  ];
  const issues = validate(config, context()).filter(issue => /ms:/.test(issue.message));
  expect(issues.map(issue => issue.severity)).toEqual(["info", "info"]);
  expect(issues[0].message).toContain("此 ID 未在已导入的包中找到");
});

it("resolves pack-local named imports and loop keys, skipping dynamic or unrelated data", async () => {
  const zip = new JSZip();
  zip.file("scripts/config.js", `
    export const ID = 'ms:upper_realm';
    export const REALMS = { 'ms:one': { name: 'ms:ignored' }, 'ms:two': {}, invalid: {} };
  `);
  zip.file("scripts/core/main.js", `
    import { ID as realm, REALMS } from "../config.js";
    throw new Error("must never execute");
    const registry = event.dimensionRegistry;
    registry.registerCustomDimension(realm);
    for (const id of Object.keys(REALMS)) registry.registerCustomDimension(id);
    for (const [key, value] of Object.entries({"ms:three": 3})) registry.registerCustomDimension(key);
    const ids = ["ms:four", dynamic(), "ms:five"];
    for (const item of ids) registry.registerCustomDimension(item);
    for (const id of ['ms:six']) registry.registerCustomDimension(id);
    // registry.registerCustomDimension("ms:comment");
    registry.registerCustomDimension("ms:" + generate());
    registry.registerCustomDimension(REALMS);
    function run(realm) { registry.registerCustomDimension(realm); }
    "registry.registerCustomDimension('ms:fake')";
  `);
  zip.file("scripts/bad.js", "event.dimensionRegistry.registerCustomDimension(");
  zip.file("outside.js", 'r.registerCustomDimension("ms:outside")');
  zip.file("RP/manifest.json", JSON.stringify({ modules: [{ type: "resources" }] }));
  zip.file("RP/scripts/main.js", 'r.registerCustomDimension("ms:resource")');
  const { catalog } = await readPackImport([await zip.generateAsync({ type: "uint8array" })]);
  expect(Object.keys(catalog).sort()).toEqual(["five", "four", "one", "six", "three", "two", "upper_realm"].map(s => "dimension:ms:" + s));
});

it.skipIf(!process.env.WUPO_ADDON)("reads WUPO V1.8.81 structures and all six dimensions from the Sample release", async () => {
  const { catalog, structures } = await readPackImport([readFileSync(process.env.WUPO_ADDON!)]);
  expect(Object.keys(structures.get(0) ?? {}).sort()).toEqual(
    ["forge_ruin", "grave_1", "grave_2", "heng_ferry", "ms_train_1", "sword_train_1", "void_cemetery_1"].map(id => "ms:" + id));
  expect(Object.keys(catalog).filter(k => k.startsWith("dimension:")).sort()).toEqual(
    ["heng_maze", "inner_world", "kai_maze", "quan_maze", "upper_realm", "yao_maze"].map(id => "dimension:ms:" + id));
});

it("uses obsidian for custom dimension targets and filters without overriding the quest icon", async () => {
  const dimensionId = "ms:grove";
  const config = loadSampleConfig(), quest = config.campaigns[0].quests[0];
  quest.icon = "minecraft:diamond";
  quest.conditions = [
    { type: "reach_dimension", id: "dim", dimensionId },
    { type: "reach_area", id: "area", dimensionId, min: [0, 0, 0], max: [5, 5, 5] },
  ];
  for (const c of quest.conditions) expect(conditionIconItem(c)).toBe("minecraft:obsidian");
  const ctx = { ...context(), locale: "zh_CN" as const };
  expect(describeResource("dimension", dimensionId, ctx, {}).icon).toMatch(/obsidian/);
  for (const preview of [true, false]) {
    const { chestUi } = await buildPackFiles({ config, ...ctx, identity: newIdentity(), template: loadTemplate(),
      loadFrame: loadPublicFrame, confirmOverLimit: true }, preview);
    const ui = JSON.stringify(chestUi);
    expect(ui.match(/textures\/blocks\/obsidian/g)?.length).toBeGreaterThanOrEqual(2);
    expect(ui.includes("textures/items/diamond")).toBe(true);
  }
});
