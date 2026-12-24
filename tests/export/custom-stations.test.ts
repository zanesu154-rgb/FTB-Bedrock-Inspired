import { decode } from "fast-png";
import { expect, it } from "vitest";
import { usedBackgroundIds } from "../../src/export/background";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { paintStation } from "../../src/export/stationArt";
import { questConfigSchema, type QuestConfig, type Recipe, type RecipeCell, type Station } from "../../src/schema/quest";
import { blankRecipe, cellAt, missingCells, withCell, withFluid, withStation, withoutRecipes } from "../../src/schema/recipe";
import { contentBox, moveCells, partBox, slotsOverlap, stationArt, stationUsers, trimStation } from "../../src/schema/station";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";

const cell = (id: string, count?: number): RecipeCell => ({ items: [{ itemId: "minecraft:" + id }], ...(count ? { count } : {}) });
const crusher: Station = {
  id: "st_crusher", titleKey: "tzgq.station.st_crusher.title", size: [106, 50],
  parts: [{ kind: "energy", x: 0, y: 0 }, { kind: "arrow", x: 46, y: 18 }],
  inputs: [{ x: 21, y: 17, frame: "slot", required: true }],
  outputs: [{ x: 85, y: 5, frame: "large" }, { x: 85, y: 33, frame: "slot" }],
};
const ref = { station: "custom", stationId: crusher.id } as const;
const recipe: Recipe = { ...blankRecipe("r", ref, [crusher]), inputs: [cell("iron_ore")], output: cell("raw_iron", 2), moreOutputs: [cell("gravel", 3)] };
const sample = (recipes: Recipe[], stations?: Station[]): QuestConfig => {
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].recipes = recipes;
  return stations ? { ...config, stations } : config;
};
const art = (name: string) => loadTemplate().get(`Quests_RP/textures/tzgq/recipe/parts/${name}.png`)!;
const find = (control: UiControl, name: RegExp): [string, UiControl][] => (control.controls ?? []).flatMap(group =>
  Object.entries(group).flatMap(([key, child]) => [...(name.test(key) ? [[key, child] as [string, UiControl]] : []), ...find(child, name)]));

async function build(id: "adrift" | "btb" | "journal", config: QuestConfig, backgrounds?: Map<string, Uint8Array>, extra: Record<string, string> = {}) {
  const { lang, skin } = withLang(config);
  Object.assign(lang.en_US, { [crusher.titleKey]: "Crusher", ...extra });
  Object.assign(lang.zh_CN, { [crusher.titleKey]: "粉碎机" });
  const { files } = await buildPackFiles({ config, lang, skin: { ...skin, id }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame, backgrounds });
  const read = (path: string) => new TextDecoder().decode(files.get(path));
  return { files, read, raw: JSON.parse(read("Quests_RP/ui/chest_screen.json")) as Record<string, UiControl> };
}

it("has part files of the size the layout counts on", () => {
  for (const [name, size] of Object.entries(stationArt)) {
    const { width, height } = decode(art(name));
    expect([width, height], name).toEqual([...size]);
  }
});

it("shows a custom station in every layout as one picture", async () => {
  const config = sample([recipe], [crusher]);
  for (const id of ["adrift", "btb", "journal"] as const) {
    const { files, raw, read } = await build(id, config);
    expect([...files.keys()].filter(path => path.includes("/recipe/")), id).toEqual(["Quests_RP/textures/tzgq/recipe/custom_st_crusher.png"]);
    const row = Object.values(raw).filter(value => typeof value === "object").flatMap(control => find(control, /^recipe_0$/))[0][1];
    expect(find(row, /^picture$/)[0][1]).toMatchObject({ size: [106, 50], texture: "textures/tzgq/recipe/custom_st_crusher" });
    expect(find(row, /^item_/).map(([name]) => name)).toEqual(["item_0", "item_output", "item_output_count", "item_output1", "item_output1_count"]);
    const at = (name: RegExp) => find(row, name)[0][1].offset as number[];
    expect([at(/^item_output1$/)[0] - at(/^picture$/)[0], at(/^item_output1$/)[1] - at(/^picture$/)[1]]).toEqual([85, 33]);
    expect(read("Quests_RP/texts/zh_CN.lang")).toMatch(/recipe\.0\.title=粉碎机/);
    expect(read("Quests_RP/texts/ja_JP.lang")).toMatch(/recipe\.0\.title=Crusher/);
  }
});

it("leaves out stations no recipe uses, and changes nothing else", async () => {
  const plain = await build("adrift", loadSampleConfig());
  const unused = await build("adrift", { ...loadSampleConfig(), stations: [crusher] });
  expect([...unused.files.keys()]).toEqual([...plain.files.keys()]);
  expect(unused.read("Quests_RP/ui/chest_screen.json")).toBe(plain.read("Quests_RP/ui/chest_screen.json"));
});

it("paints parts, pictures and frames in order", () => {
  const solid = (width: number, height: number, color: number[]) => encodePNG(Uint8Array.from({ length: width * height * 4 }, (_, i) => color[i % 4]), width, height);
  const station: Station = { ...crusher, size: [40, 30], parts: [
    { kind: "image", assetId: "img_a", x: 0, y: 0, width: 40, height: 20 }, { kind: "arrow", x: 0, y: 0, turn: 1 },
  ], inputs: [{ x: 21, y: 3, frame: "slot" }], outputs: [] };
  // Twice as sharp as the parts, so the whole texture doubles.
  const { width, height, data } = decode(paintStation(station, art, () => solid(80, 40, [200, 10, 10, 255])));
  expect([width, height]).toEqual([80, 60]);
  const pixel = (x: number, y: number) => [...data.slice((y * 2 * width + x * 2) * 4, (y * 2 * width + x * 2) * 4 + 4)];
  expect(pixel(18, 1)).toEqual([200, 10, 10, 255]);
  expect(pixel(5, 28)[3]).toBe(0);
  // The arrow points down: its shaft runs through the middle at the top, and its tip is at the bottom.
  expect(partBox(station.parts[1])).toEqual({ x: 0, y: 0, width: 15, height: 22 });
  expect(pixel(7, 1)).toEqual([139, 139, 139, 255]);
  expect(pixel(1, 1)).toEqual([200, 10, 10, 255]);
  expect(pixel(20, 2)).toEqual([55, 55, 55, 255]);
  expect(pixel(24, 8)).toEqual([139, 139, 139, 255]);
  // Outlines from a pack go over the slot frame.
  const over = decode(paintStation({ ...station, parts: [{ kind: "image", assetId: "img_a", x: 20, y: 2, width: 18, height: 18, front: true, turn: 1 }] }, art, () => solid(18, 18, [9, 9, 9, 255])));
  expect([...over.data.slice((8 * over.width + 24) * 4, (8 * over.width + 24) * 4 + 4)]).toEqual([9, 9, 9, 255]);
});

it("cuts off empty space and notices slots on top of each other", () => {
  const trimmed = trimStation({ ...crusher, parts: [{ kind: "plus", x: 30, y: 12 }], inputs: [{ x: 11, y: 11, frame: "slot" }], outputs: [{ x: 60, y: 11, frame: "large" }] });
  expect(trimmed.size).toEqual([71, 26]);
  expect(contentBox(trimmed)).toEqual({ x: 0, y: 0, width: 71, height: 26 });
  expect(slotsOverlap(crusher)).toBe(false);
  expect(slotsOverlap({ inputs: [{ x: 0, y: 0, frame: "none" }], outputs: [{ x: 15, y: 0, frame: "none" }] })).toBe(true);
});

it("keeps items with their slot when slots are removed, added or reordered", () => {
  const full: Recipe = { ...recipe, inputs: [cell("dirt"), null, cell("sand")], ways: [[cell("clay"), null, null]] };
  const next = moveCells(full, crusher.id, { inputs: [2, undefined, 0], outputs: [1, 0] });
  expect(next.inputs).toEqual([cell("sand"), null, cell("dirt")]);
  expect(next.ways).toEqual([[null, null, cell("clay")]]);
  expect(next.output).toEqual(cell("gravel", 3));
  expect(next.moreOutputs).toEqual([cell("raw_iron", 2)]);
  expect(moveCells(full, crusher.id, { inputs: [0], outputs: [0] })).not.toHaveProperty("moreOutputs");
  expect(moveCells(full, "other", { inputs: [], outputs: [] })).toBe(full);
});

it("fills further outputs and keeps what fits when the station changes", () => {
  const blank = blankRecipe("r", ref, [crusher]);
  expect(missingCells(blank, [crusher])).toEqual([0, "output"]);
  const filled = withCell(blank, "output1", cell("gravel"), [crusher]);
  expect(cellAt(filled, "output1")).toEqual(cell("gravel"));
  expect(withCell(filled, "output1", null, [crusher])).toEqual(blank);
  const furnace = withStation(recipe, "furnace", [crusher]);
  expect(furnace).not.toHaveProperty("stationId");
  expect(furnace).not.toHaveProperty("moreOutputs");
  expect(furnace.inputs[0]).toEqual(cell("iron_ore"));
  expect(withStation(furnace, ref, [crusher])).toMatchObject({ ...ref, inputs: [cell("iron_ore")], output: cell("raw_iron", 2) });
});

it("shows liquids under the marks of their tank, and hints only in empty slots", async () => {
  const solid = (width: number, height: number) => encodePNG(new Uint8Array(width * height * 4).fill(255), width, height);
  const cellar: Station = { id: "st_cell", titleKey: crusher.titleKey, size: [80, 50],
    parts: [{ kind: "image", assetId: "img_marks", x: 1, y: 1, width: 16, height: 48, front: true }], inputs: [{ x: 30, y: 1, frame: "slot", hint: "img_hint" }], outputs: [],
    tanks: [{ x: 1, y: 1, width: 16, height: 48, frame: true }, { x: 63, y: 1, width: 16, height: 48, output: true, frame: true }] };
  const at = { station: "custom", stationId: cellar.id } as const;
  const poured: Recipe = { ...blankRecipe("r", at, [cellar]), fluids: [{ picture: "water", amount: 1000 }, { picture: "img_gas", textKey: "t.gas" }] };
  expect(missingCells(poured, [cellar])).toEqual([]);
  expect(missingCells(blankRecipe("r", at, [cellar]), [cellar])).toEqual([0, "output"]);
  expect(withFluid(withFluid(poured, 0, null, [cellar]), 1, null, [cellar])).not.toHaveProperty("fluids");
  const files = new Map([["img_marks", solid(16, 48)], ["img_hint", solid(16, 16)], ["img_gas", solid(16, 48)]]);
  const config = sample([poured], [cellar]);
  expect(usedBackgroundIds(config).sort()).toEqual(["img_gas", "img_hint", "img_marks"]);
  for (const id of ["adrift", "journal"] as const) {
    const pack = await build(id, config, files, { "t.gas": "Steam" });
    const paths = [...pack.files.keys()].filter(path => path.includes("/recipe/")).map(path => path.split("/").at(-1)).sort();
    expect(paths).toEqual(["custom_st_cell.png", "custom_st_cell_front.png", "fluid_water.png", "img_gas.png", "img_hint.png"]);
    const row = Object.values(pack.raw).filter(value => typeof value === "object").flatMap(control => find(control, /^recipe_0$/))[0][1];
    expect(find(row, /^(?:picture|item_)/).map(([name]) => name)).toEqual(["picture", "picture_fluid_0", "picture_fluid_1", "picture_front", "item_0"]);
    expect(pack.read("Quests_RP/texts/en_US.lang")).toMatch(/recipe\.0\.materials=Water 1000 mB\s/);
  }
  const filled = await build("adrift", sample([{ ...poured, inputs: [cell("sand")] }], [cellar]), files, { "t.gas": "Steam" });
  expect([...filled.files.keys()].some(path => path.endsWith("img_hint.png"))).toBe(false);
  // Liquids stay in their tank when tanks are reordered.
  expect(moveCells(poured, cellar.id, { inputs: [0], outputs: [], tanks: [1, undefined] }).fluids).toEqual([poured.fluids![1], null]);
});

it("checks stations and what they refer to", () => {
  const issues = (config: QuestConfig) => validate(questConfigSchema.parse(config), withLang(config) as never).map(issue => issue.code);
  expect(issues(sample([recipe]))).toContain("recipe.station");
  expect(issues(sample([recipe], [crusher]))).toContain("lang.missing");
  expect(issues(sample([recipe], [{ ...crusher, outputs: [] }]))).toContain("station.slots");
  expect(issues(sample([recipe], [{ ...crusher, size: [60, 50] }]))).toContain("station.size");
  const picture: Station = { ...crusher, parts: [{ kind: "image", assetId: "img_a", x: 0, y: 0, width: 50, height: 20 }] };
  expect(issues(sample([recipe], [picture]))).toContain("background.missing");
  // Backups keep the picture.
  expect(usedBackgroundIds(sample([], [picture]))).toContain("img_a");
  expect(stationUsers(sample([recipe], [crusher]), crusher.id)).toHaveLength(1);
  expect(withoutRecipes(sample([], [{ ...crusher, icon: "demo:machine" }]))).not.toHaveProperty("stations");
});
