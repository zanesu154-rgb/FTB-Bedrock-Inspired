import { selfCheck } from "../../src/export/selfCheck";
import { validate } from "../../src/schema/validate";
import "fake-indexeddb/auto";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { useEditor } from "../../src/store/editorStore";
import { decodeBackup } from "../../src/store/backup";
import { packRemovalReferences } from "../../src/editor/packReferences";
import { parseConfig } from "../../src/schema/quest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const state = useEditor.getState;
const target = { id: "find", type: "enter_structure" as const, structureId: "ms:ruin" };
async function pack(salt: number) {
  const zip = new JSZip();
  zip.file("BP/manifest.json", JSON.stringify({ header: { name: "Ruins", uuid: "11111111-1111-4111-8111-111111111111", version: [1,0,0] } }));
  for (const type of ["random_spread", "concentric_rings"]) {
    zip.file("BP/worldgen/structure_sets/" + type + ".json", JSON.stringify({ "minecraft:structure_set": {
      dimension: "ms:inner_world", placement: { type: "minecraft:" + type, salt, spacing: 24, separation: 8, spread_type: "triangular" },
      structures: [{ structure: type === "random_spread" ? "ms:ruin" : "ms:rings" }, "ms:other", "minecraft:village"],
    } }));
  }
  zip.file("BP/worldgen/structures/sub/ruin.json", JSON.stringify({ "minecraft:jigsaw": {
    description: { identifier: target.structureId }, biome_filters: { test: "is_biome", value: "plains" },
  } }));
  zip.file("RP/texts/zh_CN.lang", "structure.ms:ruin.name=遗迹");
  return new File([await zip.generateAsync({ type: "arraybuffer" })], salt + ".mcaddon");
}

it("defaults to 32 and rejects out-of-range radii", () => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests[0];
  Object.assign(quest, { conditions: [target] });
  expect(parseConfig(config).campaigns[0].quests[0].conditions[0]).toMatchObject({ radius: 32 });
  for (const radius of [15, 65]) {
    quest.conditions = [{ ...target, radius }];
    expect(() => parseConfig(config)).toThrow();
  }
});

it("preserves per-pack placements through backups, removal and undo and exports only references", async () => {
  await state().createProject("Structures", "sample");
  await state().importMainPack([await pack(1)]);
  await state().importMainPack([await pack(2)], true);
  const key = "structure:ms:ruin";
  expect(Object.keys(state().importedResources).sort()).toEqual(["structure:ms:other", key]);
  expect(state().importedResources[key].placement).toMatchObject({
    salt: 2, dimensionId: "ms:inner_world", spread_type: "triangular", filter: { value: "minecraft:plains" },
  });
  const quest = state().config.campaigns[0].quests[0];
  await state().updateQuest(quest.id, { conditions: [{ ...target, radius: 32 }] });
  const hint = "使用此条件后，任务包需要基岩版 26.10 或更高版本";
  expect(state().placementMessage).toBe(hint);
  expect(validate(state().config, context({ itemNames: state().itemNames })).filter(i => i.code === "structure.engine"))
    .toEqual([{ severity: "info", code: "structure.engine", message: hint }]);
  await decodeBackup(await state().backupProject());
  state().removeImportedPack(state().packCatalog.packs[1].id);
  expect(state().importedResources[key].placement?.salt).toBe(1);
  expect(packRemovalReferences(state().config, state().packCatalog, state().packCatalog.packs[0].id)[0].loc.field).toBe("conditions.0.structureId");
  state().undo();
  expect(state().importedResources[key].placement?.salt).toBe(2);
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].conditions = [{ ...target, radius: 32 }];
  const result = await buildPackFiles({ config, ...context({ itemNames: state().itemNames }), importedResources: state().importedResources,
    identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame, confirmOverLimit: true });
  const read = (path: string) => new TextDecoder().decode(result.files.get(path));
  const source = read("Quests_BP/scripts/config/quests_config.js");
  expect(source).toContain("triangular");
  expect(source).not.toContain("ms:other");
  expect(read("Quests_BP/scripts/generated/pollers.js")).toContain('registerPoller("enter_structure", startStructurePolling)');
  checkVersions(result.files, [1, 26, 10], "2.6.0");
  for (const path of ["Quests_BP/manifest.json", "Quests_RP/manifest.json"]) {
    const files = new Map(result.files);
    const manifest = JSON.parse(read(path));
    manifest.header.min_engine_version = [1, 26, 0];
    files.set(path, new TextEncoder().encode(JSON.stringify(manifest)));
    expect(selfCheck(files, [])).toContain("最低引擎版本被改掉了");
  }
  expect(read("Quests_RP/texts/zh_CN.lang")).toContain("遗迹");
});

function checkVersions(files: Map<string, Uint8Array>, engine: number[], server: string) {
  const manifest = (kind: string) => JSON.parse(new TextDecoder().decode(files.get("Quests_" + kind + "/manifest.json")));
  for (const kind of ["BP", "RP"]) expect(manifest(kind).header.min_engine_version).toEqual(engine);
  expect(manifest("BP").dependencies).toContainEqual({ module_name: "@minecraft/server", version: server });
}

it("keeps the original versions without structure conditions", async () => {
  const config = loadSampleConfig();
  expect(validate(config, context()).some(i => i.code === "structure.engine")).toBe(false);
  const result = await buildPackFiles({ config, ...context(), identity: newIdentity(),
    template: loadTemplate(), loadFrame: loadPublicFrame, confirmOverLimit: true });
  checkVersions(result.files, [1, 26, 0], "2.4.0");
});
