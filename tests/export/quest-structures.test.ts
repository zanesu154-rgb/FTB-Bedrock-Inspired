import { expect, it } from "vitest";
import type { BookTarget } from "../../src/editor/canvasFit";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { DETAIL_SLOTS, detailName } from "../../src/export/detailUi";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { structureText } from "../../src/export/recipeText";
import guideBlocks from "../../src/guide/blocks.json";
import { structureView } from "../../src/guide/structure";
import { RELATED_SLOTS } from "../../src/schema/related";
import { questConfigSchema, type QuestConfig, type Recipe } from "../../src/schema/quest";
import { blockSlotCount, shownBlocks, structureMaterials, structureRoom } from "../../src/schema/questStructures";
import { withoutRecipes } from "../../src/schema/recipe";
import type { QuestStructure } from "../../src/schema/structureShape";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";

const cube = (edge: number, blockIds: string[], extra: Partial<QuestStructure> = {}): QuestStructure =>
  ({ size: [edge, edge, edge], blockIds, cells: Array.from({ length: edge ** 3 }, (_, i) => i % blockIds.length + 1), ...extra });
const bricks = cube(3, ["minecraft:brick_block", "minecraft:glass", "minecraft:stone"], { titleKey: "own.title" });
const hut = cube(2, ["minecraft:stone", "addon:pipe"], { textKey: "own.text" });
const recipe: Recipe = { id: "r", station: "furnace", inputs: [{ items: [{ itemId: "minecraft:iron_ore" }] }, null], output: { items: [{ itemId: "minecraft:iron_ingot" }] } };
function sample(structures: QuestStructure[], recipes?: Recipe[]) {
  const config = loadSampleConfig();
  Object.assign(config.campaigns[0].quests[0], { structures, ...(recipes ? { recipes } : {}) });
  return config;
}
async function build(id: "adrift" | "btb" | "blueprint" | "journal", config: QuestConfig, bookTarget?: BookTarget) {
  const { lang, skin } = withLang(config);
  for (const locale of ["en_US", "zh_CN"]) Object.assign(lang[locale], { "own.title": "Kiln", "own.text": "Any wood" });
  const itemNames = { "minecraft:brick_block": ["Bricks", "砖块"], "minecraft:glass": ["Glass", "玻璃"], "minecraft:stone": ["Stone", "石头"], "addon:pipe": ["Pipe", "管道"] } as never;
  const pack = await buildPackFiles({ config, lang, bookTarget, skin: { ...skin, id }, itemNames, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const read = (path: string) => new TextDecoder().decode(pack.files.get(path));
  return { files: pack.files, read, raw: expandChestTemplates(JSON.parse(read("Quests_RP/ui/chest_screen.json"))) as Record<string, UiControl> };
}
const all = (controls: unknown, name: RegExp): [string, UiControl][] => controls && typeof controls === "object" ? Object.entries(controls).flatMap(([key, child]) =>
  [...(name.test(key) ? [[key, child] as [string, UiControl]] : []), ...all(child, name)]) : [];

it.each(["adrift", "btb", "blueprint", "journal"] as const)("draws blocks from slots of their own in the %s skin", async id => {
  const { raw, read, files } = await build(id, sample([bricks, hut], [recipe]));
  const style = id === "journal" ? "journal" : "dark";
  const pictures = all(raw, /^structure_art$/).map(([, control]) => control), slots = read("Quests_BP/scripts/generated/blocks.js");
  const start = Number(/"detailStart\\":(\d+)/.exec(read("Quests_BP/scripts/generated/layout.js"))![1]) + DETAIL_SLOTS;
  expect(pictures.length).toBeGreaterThanOrEqual(2);
  const ids = shownBlocks({ structures: [bricks, hut], conditions: [] });
  expect(slots).toContain(`export const blockSlot = ${DETAIL_SLOTS};`);
  expect(slots).toContain(JSON.stringify(ids));
  for (const [i, part] of [bricks, hut].entries()) {
    const view = structureView(part, structureRoom(part, style)), { size, controls } = pictures[i];
    expect(size).toEqual([view.width, view.height]);
    expect(controls).toHaveLength(view.cells.length);
    controls!.forEach((group, j) => {
      const [name, block] = Object.entries(group)[0], { x, y } = view.cells[j];
      expect(name).toBe(`block_${j}@common.item_renderer`);
      expect(block.offset).toEqual([x, y]);
      expect(ids[block.collection_index! as number - start]).toBe(part.blockIds[view.cells[j].block]);
    });
  }
  // Recipes come first.
  const text = JSON.stringify(raw);
  expect(text.indexOf('"recipe_0"')).toBeLessThan(text.indexOf('"structure_0"'));
  const strings = read("Quests_RP/texts/en_US.lang");
  expect(strings).toMatch(/structure\.0\.title=Kiln/);
  expect(strings).toMatch(/structure\.0\.blocks=Bricks ×9, Glass ×9, Stone ×9/);
  expect(strings).toMatch(/structure\.1\.blocks=Any wood/);
  expect(read("Quests_BP/scripts/ui/chest.js")).toContain("function placeBlocks");
  expect(read("Quests_BP/scripts/ui/chest.js")).not.toContain("@blocks");
  // Nothing of the game or of add-ons is packed.
  expect([...files.keys()].filter(path => /brick_block|textures\/blocks/.test(path))).toEqual([]);
});

it("puts the blocks before the rows of related quests, and one set serves all quests", async () => {
  const config = sample([bricks]);
  config.campaigns[0].quests[1].structures = [hut];
  config.campaigns[0].quests.find(quest => quest.id === "nether")!.related = { deps: true };
  expect(blockSlotCount(config)).toBe(3);
  const { read } = await build("btb", config);
  expect(read("Quests_BP/scripts/generated/layout.js")).toContain(`\\"detailSlots\\":${DETAIL_SLOTS + 3 + RELATED_SLOTS}`);
});

it("shows them in bounties too", async () => {
  const config = loadSampleConfig(), quest = config.campaigns[0].quests[0];
  config.bounties = [{ id: "board", titleKey: quest.titleKey, icon: "book", slots: 1, maxActive: 1, refreshMinutes: 5, cooldownMinutes: 5, failedCooldownMinutes: 3, abandonCooldownMinutes: 8, pools: [{ id: "pool", weight: 1, bounties: [{ id: "build", titleKey: quest.titleKey, descriptionKey: quest.descriptionKey, icon: "book", weight: 1, reputation: 1,
    conditions: [{ id: "c", type: "checkmark" }], rewards: [{ id: "r", type: "xp", amount: 1, unit: "points" }], structures: [bricks] }] }] }] as never;
  for (const id of ["btb", "journal"] as const) {
    const { raw, read } = await build(id, config);
    expect(all(raw, /^structure_art$/).length).toBeGreaterThan(0);
    expect(read("Quests_BP/scripts/generated/blocks.js")).toMatch(/\/build":\["minecraft:/);
    expect(read("Quests_BP/scripts/generated/bounty.js")).not.toContain("structures");
  }
});

it("adds nothing to books without them", async () => {
  const { read, files } = await build("btb", loadSampleConfig());
  expect(files.has("Quests_BP/scripts/generated/blocks.js")).toBe(false);
  expect(read("Quests_BP/scripts/ui/chest.js")).not.toMatch(/blocks\.js|placeBlocks|entry\?\.block|@blocks/);
  expect(read("Quests_RP/ui/chest_screen.json")).not.toContain("item_renderer");
});

it("fits the column by itself, and grows past it when the author wants", () => {
  for (const edge of [1, 3, 9]) {
    const part = cube(edge, ["minecraft:stone"]), view = structureView(part, structureRoom(part, "dark"));
    expect(view.width).toBeLessThanOrEqual(155);
    expect(view.height).toBeLessThanOrEqual(62);
  }
  const large = cube(9, ["minecraft:stone"], { iconSize: 32 }), view = structureView(large, structureRoom(large, "dark"));
  expect(view.width).toBeLessThanOrEqual(155);
  expect(view.height).toBeGreaterThan(62);
});

it("counts every block, the most first, in two lines at most", () => {
  const part = cube(3, ["minecraft:a", "minecraft:b"]);
  part.cells.fill(2, 0, 20);
  expect(structureMaterials(part).map(({ count }) => count)).toEqual([24, 3].map((_, i) => part.cells.filter(cell => cell === 2 - i).length));
  const many = cube(3, Array.from({ length: 24 }, (_, i) => `minecraft:block_with_a_long_name_${i}`));
  expect(structureText(many, "en_US", id => id)).toMatch(/…$/);
  expect(structureText(many, "en_US", id => id, " Any\nwood ")).toBe("Any wood");
});

it("reports what cannot be shown", () => {
  const codes = (config: QuestConfig) => validate(config, context({ ...withLang(config) })).filter(issue => issue.code.startsWith("structures.")).map(issue => issue.code);
  expect(codes(sample([bricks]))).toEqual([]);
  expect(codes(sample([bricks, bricks, bricks], [recipe]))).toEqual([]);
  expect(codes(sample([bricks, bricks, bricks, bricks], [recipe]))).toEqual(["structures.limit"]);
  expect(codes(sample([{ size: [1, 1, 1], blockIds: [], cells: [0] }]))).toEqual(["structures.empty"]);
  const kinds = (from: number) => cube(3, Array.from({ length: 13 }, (_, i) => `minecraft:x${from + i}`));
  expect(codes(sample([kinds(0), kinds(13)]))).toEqual(["structures.kinds"]);
  expect(questConfigSchema.safeParse(sample([bricks])).success).toBe(true);
  expect(questConfigSchema.safeParse(sample([{ ...bricks, cells: [1] }])).success).toBe(false);
  expect(questConfigSchema.safeParse(sample([{ size: [1, 1, 1], blockIds: ["minecraft:stone"], cells: [2] }])).success).toBe(false);
});

it("does not make their add-ons necessary", () => {
  expect(JSON.stringify(withoutRecipes(sample([hut])))).not.toContain("addon:pipe");
});

// Seen in the game: blocks show on layer 59 and not on 105 (docs/spec/quest-structures.md).
it.each([["btb", false], ["btb", true], ["blueprint", false], ["blueprint", true], ["adrift", false], ["journal", false]] as const)("keeps the blocks of the %s skin on a low layer (full screen and edited in the game: %s)", async (id, more) => {
  const config = sample([bricks]);
  if (more) Object.assign(config, { ingameEditing: true });
  const { raw } = await build(id, config, more ? { kind: "full" } : undefined);
  const layers: number[] = [];
  const visit = (key: string, control: UiControl, base: number) => {
    const layer = base + (control.layer ?? 0), content = raw[String(control.$scrolling_content ?? "").replace("chest.", "")];
    if (/^block_\d+@/.test(key)) layers.push(layer);
    if (content) visit("", content, layer + 2);
    for (const group of control.controls ?? []) for (const [name, child] of Object.entries(group)) visit(name, child, layer);
  };
  visit("", raw.tzgq_quest_book, 0);
  expect(layers.length).toBeGreaterThan(0);
  expect(Math.max(...layers)).toBeLessThanOrEqual(55);
});

it("leaves the layers of books without them alone", async () => {
  const detail = (raw: Record<string, UiControl>) => all(raw, /^tzgq_shared_detail_underlay$/)[0][1].layer!;
  expect(detail((await build("btb", loadSampleConfig())).raw)).toBe(420);
  expect(detail((await build("btb", sample([bricks]))).raw)).toBeLessThan(50);
});

it("names every block that a picture can show", () => {
  const ids = [...guideBlocks.solid, ...guideBlocks.shaped, "stone_block_slab"];
  expect(ids.filter(id => !detailName(`minecraft:${id}`, "item"))).toEqual([]);
});
