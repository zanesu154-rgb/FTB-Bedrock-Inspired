import { expect, it } from "vitest";
import blocks from "../../src/guide/blocks.json";
import { chapterRequirements } from "../../src/export/chapterRequirements";
import { canonicalize } from "../../src/export/configJs";
import { defaultConditionText } from "../../src/export/detailUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { onlyCommon, worldIds } from "../../src/export/worldStructure";
import { itemOf } from "../../src/guide/mcstructure";
import type { ImportedResources } from "../../src/editor/mainPack";
import { allowedTarget } from "../../src/editor/resourceCatalog";
import { conditionIconItem } from "../../src/schema/conditionArt";
import { questConfigSchema, type Condition, type Recipe } from "../../src/schema/quest";
import { allStructures, blockSlotCount, hasBlockPictures, pictureCount, shownBlocks } from "../../src/schema/questStructures";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

type Built = Extract<Condition, { type: "build_structure" }>;
type Active = Extract<Condition, { type: "active_multiblock" }>;
const built = (extra: Partial<Built> = {}): Built => ({ id: "kiln", type: "build_structure", size: [2, 2, 1], blockIds: ["minecraft:brick_block", "minecraft:oak_slab"], cells: [1, 1, 1, 2], picture: true, ...extra });
const active = (extra: Partial<Active> = {}): Active => ({ id: "machine", type: "active_multiblock", radius: 8, ...extra });
function sample(...conditions: Condition[]) {
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].conditions = conditions;
  return config;
}
const codes = (conditions: Condition[], importedResources?: ImportedResources) => validate(sample(...conditions), context({ importedResources }))
  .filter(issue => /^(build|multiblock|structures)\./.test(issue.code)).map(issue => issue.code);
const uc: ImportedResources = { "utilitycraft:steel_casing": { id: "utilitycraft:steel_casing", names: {}, packs: [{ uuid: "a", version: [1, 0, 0], name: "HM" }], icon: "", kind: "block" } } as never;

it("reads the world names of a block back as that block", () => {
  for (const name of [...blocks.solid, ...blocks.shaped]) for (const id of worldIds("minecraft:" + name)) expect(itemOf(id)).toBe("minecraft:" + name);
  expect(worldIds("minecraft:cut_copper_slab")).toEqual(["minecraft:cut_copper_slab", "minecraft:double_cut_copper_slab"]);
  expect(worldIds("pack:oak_slab")).toEqual(["pack:oak_slab"]);
});

it("accepts only whole structures and sensible ranges", () => {
  expect(questConfigSchema.safeParse(sample(built(), active(), active({ id: "b", blockId: "utilitycraft:primitive_forge", radius: 16 }))).success).toBe(true);
  for (const wrong of [built({ cells: [1, 1, 1] }), built({ cells: [1, 1, 1, 3] }), built({ size: [10, 1, 1] }), active({ radius: 1 }), active({ radius: 17 })])
    expect(questConfigSchema.safeParse(sample(wrong)).success).toBe(false);
});

it("points out empty, small and common structures", () => {
  expect(codes([built({ picture: undefined })])).toEqual([]);
  expect(codes([built({ picture: undefined, cells: [0, 0, 0, 0] })])).toEqual(["build.empty"]);
  expect(codes([built({ picture: undefined, cells: [1, 0, 0, 2] })])).toEqual(["build.few"]);
  expect(codes([built({ picture: undefined, blockIds: ["minecraft:stone", "minecraft:dirt"] })])).toEqual(["build.common"]);
  expect(onlyCommon(built())).toBe(false);
});

it("warns when UtilityCraft is not imported", () => {
  expect(codes([active()])).toEqual(["multiblock.pack"]);
  expect(codes([active()], uc)).toEqual([]);
  const entity: ImportedResources = { "entity:utilitycraft:machine_entity": { ...Object.values(uc)[0], id: "utilitycraft:machine_entity", kind: "entity" } } as never;
  const config = sample(active()), chapter = config.campaigns[0].quests[0].chapterId;
  expect(chapterRequirements(config, entity)[config.campaigns[0].id][chapter].packs.map(pack => pack.name)).toEqual(["HM"]);
});

it("offers only controllers and the primitive forge", () => {
  const entry = Object.values(uc)[0], imported = { ...uc, "utilitycraft:power_condenser_controller": entry };
  expect(["utilitycraft:steel_casing", "utilitycraft:power_condenser_controller", "utilitycraft:not_imported", "minecraft:stone"].map(id => allowedTarget("active_multiblock", id, imported))).toEqual([false, true, true, false]);
});

it("counts its picture with the others of the quest", () => {
  const config = sample(built(), built({ id: "plain", picture: undefined })), quest = config.campaigns[0].quests[0];
  quest.structures = [{ size: [1, 1, 1], blockIds: ["minecraft:glass"], cells: [1], titleKey: "own.title" }];
  expect(allStructures(quest).map(part => part.blockIds[0])).toEqual(["minecraft:glass", "minecraft:brick_block"]);
  expect(pictureCount(quest)).toBe(2);
  expect(shownBlocks(quest)).toEqual(["minecraft:glass", "minecraft:brick_block", "minecraft:oak_slab"]);
  expect(blockSlotCount(config)).toBe(3);
  quest.recipes = Array.from({ length: 3 }, (_, i): Recipe => ({ id: "r" + i, station: "furnace", inputs: [{ items: [{ itemId: "minecraft:iron_ore" }] }, null], output: { items: [{ itemId: "minecraft:iron_ingot" }] } }));
  expect(validate(config, context()).map(issue => issue.code)).toContain("structures.limit");
  expect(hasBlockPictures(sample(built({ picture: undefined })))).toBe(false);
});

it("writes the texts and chooses the icons", () => {
  const text = (entry: Condition) => defaultConditionText(entry, "zh_CN", key => key, { "utilitycraft:power_condenser_controller": { en_US: "Power Condenser Controller" } });
  expect([built(), built({ picture: undefined }), active(), active({ blockId: "utilitycraft:power_condenser_controller", radius: 5 })].map(text))
    .toEqual(["搭好图中的结构", "搭好指定的结构", "8 格内有已经启动的多方块机器", "5 格内有已经启动的 Power Condenser Controller"]);
  expect([built(), active(), active({ blockId: "utilitycraft:primitive_forge" })].map(conditionIconItem)).toEqual(["minecraft:brick_block", "minecraft:blast_furnace", "utilitycraft:primitive_forge"]);
});

it("exports what the scripts read", () => {
  const [structure, machine] = (canonicalize(sample(built({ dimensionId: "minecraft:nether" }), active({ blockId: "a:b", blockIds: ["a:c"] }))) as { campaigns: { quests: { conditions: Record<string, unknown>[] }[] }[] }).campaigns[0].quests[0].conditions;
  expect(structure).toEqual({ id: "kiln", type: "build_structure", size: [2, 2, 1], blocks: [["minecraft:brick_block"], ["minecraft:oak_slab", "minecraft:oak_double_slab"]], cells: [1, 1, 1, 2], first: 2, dimensionId: "minecraft:nether" });
  expect(machine).toEqual({ id: "machine", type: "active_multiblock", blockId: "a:b", ids: ["a:b", "a:c"], radius: 8 });
});

it("ships each script only for books that use it, and draws the picture", async () => {
  const build = async (...conditions: Condition[]) => (await buildPackFiles({ config: sample(...conditions), ...context(), template: loadTemplate(), identity: newIdentity(), loadFrame: loadPublicFrame, confirmOverLimit: true })).files;
  const read = (files: Map<string, Uint8Array>, path: string) => new TextDecoder().decode(files.get("Quests_BP/scripts/" + path));
  const none = await build({ id: "a", type: "checkmark" }), both = await build(built(), active()), hidden = await build(built({ picture: undefined }));
  for (const [files, structure, machine] of [[none, false, false], [both, true, true], [hidden, true, false]] as const) {
    expect(files.has("Quests_BP/scripts/conditions/buildStructure.js")).toBe(structure);
    expect(files.has("Quests_BP/scripts/conditions/multiblock.js")).toBe(machine);
  }
  expect(read(both, "generated/pollers.js")).toContain('registerPoller("build_structure", startStructures)');
  expect(read(both, "generated/pollers.js")).toContain('registerPoller("active_multiblock", startMultiblocks)');
  expect(read(both, "generated/blocks.js")).toContain('["minecraft:brick_block","minecraft:oak_slab"]');
  expect(hidden.has("Quests_BP/scripts/generated/blocks.js")).toBe(false);
});
