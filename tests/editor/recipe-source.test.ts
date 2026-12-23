import JSZip from "jszip";
import { expect, it } from "vitest";
import { revision } from "../../scripts/name-shards";
import { readPackImport } from "../../src/editor/mainPack";
import { fromSource, packRecipe, potionName, readRecipes, unpackRecipe } from "../../src/editor/recipeSource";
import vanilla from "../../src/editor/vanillaRecipes.generated.json";
import { missingCells } from "../../src/schema/recipe";

const shaped = (pattern: string[], key: object, result: unknown, tags = ["crafting_table"]) =>
  ({ format_version: "1.20.10", "minecraft:recipe_shaped": { description: { identifier: "x:y" }, tags, pattern, key, result } });
const lines = (data: unknown, tags = {}) => readRecipes(data, tags).map(packRecipe);

it("reads each kind of recipe file", () => {
  // Small patterns sit where the crafting table shows them: 2×2 at the top left, one column in the middle.
  expect(lines(shaped(["##", "##"], { "#": { item: "minecraft:planks", data: 2 } }, { item: "minecraft:crafting_table" }))).toEqual(["crafting;birch_planks;birch_planks;;birch_planks;birch_planks;;;;;crafting_table"]);
  expect(lines(shaped(["A", "B", "B"], { A: "mod:gem", B: { item: "stick" } }, [{ item: "mod:sword", count: 2 }], ["mod:forge"]))).toEqual(["crafting;;mod:gem;;;stick;;;stick;;mod:sword*2"]);
  expect(lines({ "minecraft:recipe_shapeless": { tags: ["crafting_table"], ingredients: [{ item: "minecraft:paper", count: 3 }, { tag: "minecraft:coals" }], result: "minecraft:book" } }))
    .toEqual(["crafting*;paper;paper;paper;coal|charcoal;;;;;;book"]);
  expect(lines({ "minecraft:recipe_furnace": { tags: ["furnace", "smoker", "campfire"], input: "minecraft:beef", output: "minecraft:cooked_beef" } }))
    .toEqual(["furnace;beef;;cooked_beef", "smoker;beef;;cooked_beef"]);
  expect(lines({ "minecraft:recipe_smithing_transform": { tags: ["smithing_table"], template: "a:t", base: "a:b", addition: "a:c", result: "a:d" } })).toEqual(["smithing;a:t;a:b;a:c;a:d"]);
  expect(lines({ "minecraft:recipe_brewing_mix": { tags: ["brewing_stand"], input: "minecraft:potion_type:Awkward", reagent: "minecraft:sugar", output: "minecraft:potion_type:swiftness" } }))
    .toEqual(["brewing;sugar;potion@awkward;blaze_powder;potion@swiftness"]);
});

it("leaves out what it cannot show truthfully", () => {
  const unknownTag = shaped(["#"], { "#": { tag: "mod:gems" } }, "mod:ring");
  expect(lines(unknownTag)).toEqual([]);
  expect(lines(unknownTag, { "mod:gems": ["mod:ruby", "mod:opal"] })).toEqual(["crafting;;;;;mod:ruby|mod:opal;;;;;mod:ring"]);
  expect(lines(shaped(["#"], {}, "mod:ring"))).toEqual([]);
  expect(lines(shaped(["####"], { "#": "a:b" }, "mod:ring"))).toEqual([]);
  expect(lines(shaped(["#"], { "#": "a:b" }, "mod:ring", ["deprecated"]))).toEqual([]);
  expect(lines({ "minecraft:recipe_shapeless": { tags: ["stonecutter"], ingredients: ["a:b"], result: "a:c" } })).toEqual([]);
  for (const broken of [null, [], "x", { "minecraft:recipe_shaped": null }, { "minecraft:recipe_furnace": { tags: ["furnace"] } }]) expect(lines(broken)).toEqual([]);
});

it("keeps every vanilla recipe complete and names every potion", () => {
  expect(vanilla.revision).toBe(revision);
  expect(vanilla.recipes.length).toBeGreaterThan(1000);
  for (const line of vanilla.recipes) {
    const source = unpackRecipe(line)!;
    expect(packRecipe(source)).toBe(line);
    const recipe = fromSource(source, "r", type => {
      const name = potionName(type, vanilla.potions, "zh_CN", potion => potion + "（延长）");
      expect(type === "water" || name, line).toBeTruthy();
      return name;
    });
    expect(missingCells(recipe), line).toEqual([]);
  }
  const name = (type: string, locale = "en_US") => potionName(type, vanilla.potions, locale, potion => potion + " (long)");
  expect([name("water"), name("strong_healing"), name("long_swiftness"), name("long_mundane"), name("awkward", "vi_VN")])
    .toEqual([undefined, "Potion of Healing II", "Potion of Swiftness (long)", "Long Mundane Potion", "Awkward Potion"]);
});

it("reads the recipes of an imported pack, with the pack's own item tags", async () => {
  const zip = new JSZip();
  zip.file("BP/manifest.json", JSON.stringify({ header: { name: "Gems", uuid: "11111111-1111-4111-8111-111111111111" }, modules: [{ type: "data" }] }));
  zip.file("BP/items/ruby.json", JSON.stringify({ "minecraft:item": { description: { identifier: "mod:ruby" }, components: { "minecraft:tags": { tags: ["mod:gems"] } } } }));
  zip.file("BP/recipes/tools/ring.json", "// comment\n" + JSON.stringify(shaped(["#"], { "#": { tag: "mod:gems" } }, { item: "mod:ring" })));
  zip.file("BP/recipes/broken.json", "{ nope");
  const { recipes, usedArchives } = await readPackImport([await zip.generateAsync({ type: "uint8array" })]);
  expect(recipes.get(0)).toEqual(["crafting;;;;;mod:ruby;;;;;mod:ring"]);
  expect([...usedArchives]).toEqual([0]);
});
