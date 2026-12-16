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
  for (const [folder, kind, identifier] of [["biomes", "biome", "ms:grove"], ["dimension", "dimension", "ms:inner_world"], ["dimensions", "dimension", "ms:grove"]]) {
    zip.file("BP/" + folder + "/test.json", JSON.stringify({ ["minecraft:" + kind]: { description: { identifier } } }));
  }
  zip.file("RP/texts/zh_CN.lang", "biome.ms:grove.name=树丛\ndimension.ms:inner_world=内世界");
  zip.file("RP/texts/en_US.lang", "biome.ms:grove=Grove\ndimension.ms:inner_world.name=Inner World");
  const { catalogs } = await readPackImport([await zip.generateAsync({ type: "uint8array" })]);
  return catalogs.get(0)!;
}

it("imports both dimension folders and biomes into separate typed picker groups", async () => {
  const resources = await sample();
  const ctx = { ...context(), locale: "zh_CN" as const, itemNames: importedNames(resources) };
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

it("shows only a hint for script dimensions and unlisted biomes", () => {
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].conditions = [
    { type: "reach_dimension", id: "d", dimensionId: "ms:upper_realm" },
    { type: "reach_biome", id: "b", biomeId: "ms:other" },
  ];
  const issues = validate(config, context()).filter(issue => /ms:/.test(issue.message));
  expect(issues.map(issue => issue.severity)).toEqual(["info", "info"]);
  expect(issues[0].message).toContain("此 ID 未在已导入的包中找到");
});
