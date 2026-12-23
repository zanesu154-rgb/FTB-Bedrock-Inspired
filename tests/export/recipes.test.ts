import { expect, it } from "vitest";
import type { ImportedResources } from "../../src/editor/mainPack";
import { chapterRequirements } from "../../src/export/chapterRequirements";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { usedImportedResources } from "../../src/export/importedIcons";
import { gameLocales } from "../../src/export/gameLanguages";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { recipeMaterialsText } from "../../src/export/recipeText";
import { carouselReleaseIds, usedVanillaIcons } from "../../src/export/releaseIcons";
import { pngSize } from "../../src/editor/nineSlice";
import { questConfigSchema, recipeStations, type Recipe, type RecipeCell, type RecipeStation } from "../../src/schema/quest";
import { decode } from "fast-png";
import { encodePNG } from "../../src/export/png";
import { blankRecipe, missingCells, slotCarousel, recipeMaterials, stationLayouts, withCell, withoutRecipes, withStation } from "../../src/schema/recipe";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";

const cell = (id: string, count?: number): RecipeCell => ({ items: id.split(",").map(name => ({ itemId: name.includes(":") ? name : "minecraft:" + name })), ...(count ? { count } : {}) });
const filled = (station: RecipeStation): Recipe => ({
  ...blankRecipe(station, station), inputs: stationLayouts[station].inputs.map(() => cell("iron_ingot")), output: cell("iron_block", 4),
});
const sample = (recipes: Recipe[]) => {
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].recipes = recipes;
  return config;
};

async function build(id: "adrift" | "btb" | "journal", config: ReturnType<typeof loadSampleConfig>, extra: Record<string, string> = {}, releaseIcons?: Map<string, Uint8Array>) {
  const { lang, skin } = withLang(config);
  Object.assign(lang.en_US, extra);
  const pack = await buildPackFiles({ config, lang, skin: { ...skin, id }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame, releaseIcons });
  const read = (path: string) => new TextDecoder().decode(pack.files.get(path));
  return { files: pack.files, read, raw: JSON.parse(read("Quests_RP/ui/chest_screen.json")) as Record<string, UiControl> };
}
const find = (control: UiControl, name: string | RegExp): [string, UiControl][] => (control.controls ?? []).flatMap(group =>
  Object.entries(group).flatMap(([key, child]) => [...((typeof name === "string" ? key === name : name.test(key)) ? [[key, child] as [string, UiControl]] : []), ...find(child, name)]));

it("places every icon on a slot of its station's picture", () => {
  for (const station of recipeStations) {
    const { art, size, inputs, output, required } = stationLayouts[station];
    const bytes = loadTemplate().get(`Quests_RP/textures/tzgq/recipe/${art}.png`)!;
    expect(Object.values(pngSize(bytes)), station).toEqual([...size]);
    const places = [...inputs.flat(), output];
    for (const [x, y] of places) expect(x >= 1 && y >= 1 && x + 16 < size[0] && y + 16 < size[1], `${station} ${x},${y}`).toBe(true);
    expect(new Set(places.map(String)).size).toBe(places.length);
    expect(required.every(i => i < inputs.length)).toBe(true);
    expect(size[0]).toBeLessThanOrEqual(155);
  }
});

it("draws recipes beside the description, and under it in the journal", async () => {
  const recipes = [filled("crafting"), filled("brewing")];
  for (const id of ["adrift", "btb"] as const) {
    const { raw, files } = await build(id, sample(recipes));
    const contents = Object.keys(raw).filter(key => key.startsWith("detail_recipes_"));
    expect(contents).toHaveLength(1);
    const content = raw[contents[0]];
    const [[, description]] = find(content, "description"), [[, column]] = find(content, "recipes");
    expect(Number(description.size![0])).toBeLessThanOrEqual(Number((column.offset as number[])[0]));
    const rows = find(content, /^recipe_\d+$/).map(([, row]) => row);
    expect((rows[1].offset as number[])[1]).toBeGreaterThanOrEqual(Number(rows[0].size![1]));
    expect(find(rows[0], /^item_\d+$/)).toHaveLength(9);
    // One potion fills all three bottles.
    expect(find(rows[1], /^item_1/)).toHaveLength(3);
    expect(find(rows[0], "item_output_count")[0][1].text).toBe("4");
    // A recipe is static: nothing is bound to a slot.
    expect(JSON.stringify(content)).not.toMatch(/collection_index|bindings/);
    const body = expandChestTemplates(raw).tzgq_quest_book as UiControl;
    expect(find(body, "description_scroll").filter(([, scroll]) => find(scroll, "recipe_1").length)).toHaveLength(1);
    expect(find(body, "recipe_divider")).toHaveLength(1);
    expect([...files.keys()].filter(path => path.includes("/recipe/")).sort()).toEqual(["Quests_RP/textures/tzgq/recipe/brewing.png", "Quests_RP/textures/tzgq/recipe/crafting.png"]);
  }
  const { raw } = await build("journal", sample(recipes));
  const body = Object.values(raw).find(value => value?.controls?.some(group => group.recipe_0))!;
  expect(body.controls!.flatMap(Object.keys).slice(0, 5)).toEqual(["description", "recipe_gap_0", "recipe_0", "recipe_gap_1", "recipe_1"]);
});

it("keeps recipe text inside the scroll area", async () => {
  for (const id of ["adrift", "journal"] as const) {
    const { raw } = await build(id, sample([filled("crafting")]));
    const panels = Object.values(raw).flatMap(value => value?.controls ? find(value, /^recipe_\d+$/) : []);
    expect(panels.length).toBeGreaterThan(0);
    // The game draws a label with allow_clipping false even where its scroll area hides it.
    expect(JSON.stringify(panels)).not.toContain("allow_clipping");
  }
});

it("writes the author's own text under the picture", async () => {
  const recipe: Recipe = { ...filled("furnace"), textKey: "own" };
  const line = (read: (path: string) => string, locale: string) => /\.recipe\.0\.materials=(.*)/.exec(read(`Quests_RP/texts/${locale}.lang`))![1].trim();
  expect(line((await build("adrift", sample([recipe]), { own: "Smelt it at the camp" })).read, "en_US")).toBe("Smelt it at the camp");
  // Text past the two lines ends in "…".
  expect(line((await build("adrift", sample([recipe]), { own: "word ".repeat(40) })).read, "en_US")).toMatch(/^(word )+\w*…$/);
});

it("rotates several ways together, one frame per way", async () => {
  const recipe: Recipe = { ...blankRecipe("r"), output: cell("stick") };
  recipe.inputs[0] = cell("a"); recipe.inputs[1] = cell("rod");
  const second = [...recipe.inputs], third = [...recipe.inputs];
  second[0] = cell("b"); third[0] = null; third[4] = cell("c");
  recipe.ways = [second, third];
  expect(slotCarousel(recipe, 0)).toEqual({ kind: "item", slots: true, ids: ["minecraft:a", "minecraft:b", ""] });
  expect(slotCarousel(recipe, 4)!.ids).toEqual(["", "", "minecraft:c"]);
  expect(slotCarousel(recipe, 1)).toBeUndefined();
  expect(recipeMaterials(recipe).map(entry => entry.varies)).toEqual([true, false]);
  expect(missingCells({ ...recipe, ways: [second, blankRecipe("x").inputs] })).toEqual([0]);

  const icons = new Map(["a", "b", "c", "rod", "stick"].map(id => ["minecraft:" + id, encodePNG(new Uint8Array(64 * 64 * 4).fill(255), 64, 64)]));
  const { raw, files } = await build("adrift", sample([recipe]), {}, icons);
  const content = Object.entries(raw).find(([key]) => key.startsWith("detail_recipes_"))![1];
  const textures = [0, 4].map(i => find(content, "item_" + i)[0][1].texture as string);
  for (const texture of textures) expect(decode(files.get(`Quests_RP/${texture}.png`)!).width).toBe(3 * 64);
  // A slot that is empty in the shown way still appears for the ways that use it.
  expect(new Set(textures).size).toBe(2);
  expect(find(content, "item_2")).toHaveLength(0);
});

it("draws and names filled bottles", async () => {
  const recipe = filled("brewing");
  recipe.inputs[1] = { items: [{ itemId: "minecraft:potion", potion: "awkward" }] };
  recipe.output = { items: [{ itemId: "minecraft:potion", potion: "strong_swiftness" }] };
  const { raw, read } = await build("btb", sample([recipe]));
  const content = Object.entries(raw).find(([key]) => key.startsWith("detail_recipes_"))![1];
  expect(find(content, "item_output")[0][1].texture).toBe("textures/items/potion_bottle_moveSpeed");
  expect(read("Quests_RP/texts/en_US.lang")).toMatch(/\.title=Brewing Stand: Potion of Swiftness II/);
  expect(read("Quests_RP/texts/ja_JP.lang")).toMatch(/\.title=醸造台：俊敏のポーション II/);
  expect(read("Quests_RP/texts/zh_CN.lang")).toMatch(/\.materials=.*粗制药水 ×1/);
});

it("opens recipes saved with the stations of the first version", () => {
  const config = sample([filled("furnace")]);
  const saved = JSON.parse(JSON.stringify(config));
  const [quest] = saved.campaigns[0].quests;
  quest.recipes = [{ ...quest.recipes[0], station: "smoker" }, { id: "map", station: "cartography", inputs: [null, null], output: null }];
  expect(questConfigSchema.parse(saved).campaigns[0].quests[0].recipes!.map(recipe => recipe.station)).toEqual(["furnace"]);
  quest.recipes = [quest.recipes[1]];
  expect(questConfigSchema.parse(saved).campaigns[0].quests[0].recipes).toBeUndefined();
});

it("shows a bounty's recipes too", async () => {
  const config = loadSampleConfig();
  config.bounties = [{ id: "board", titleKey: "board", icon: "book", slots: 1, maxActive: 1, refreshMinutes: 5, cooldownMinutes: 5, failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
    pools: [{ id: "pool", weight: 1, bounties: [{ id: "hunt", titleKey: "title", descriptionKey: "text", icon: "book", weight: 1, reputation: 1, recipes: [filled("furnace")],
      conditions: [{ id: "check", type: "checkmark" }], rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }] }] }] }];
  const { raw, read, files } = await build("btb", config, { board: "Board", title: "Hunt", text: "Text" });
  expect(find(raw.detail_recipes_bty_hunt, "recipe_0")).toHaveLength(1);
  expect(read("Quests_RP/texts/en_US.lang")).toContain("tzgq.detail.bty_hunt.recipe.0.title=Furnace");
  expect(files.has("Quests_RP/textures/tzgq/recipe/furnace.png")).toBe(true);
  // Recipes are drawn only; the scripts know nothing about them.
  expect(read("Quests_BP/scripts/generated/bounty.js")).not.toContain("recipes");
});

it("still draws the preview while a recipe or a board is unfinished", async () => {
  const config = sample([blankRecipe("r", "smithing")]);
  config.bounties = [{ id: "board", titleKey: "board", icon: "book", slots: 8, maxActive: 1, refreshMinutes: 5, cooldownMinutes: 5, failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
    unlock: { questId: "gone" }, reputation: { objective: "rep", unlocks: [{ at: 1, slots: 4 }] },
    pools: [{ id: "pool", weight: 1, requires: { questId: "gone" }, bounties: [{ id: "hunt", titleKey: "title", descriptionKey: "text", icon: "book", weight: 1, reputation: 1,
      conditions: [{ id: "check", type: "checkmark" }], rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }] }] }] }];
  const { lang, skin } = withLang(config);
  Object.assign(lang.en_US, { board: "Board", title: "Hunt", text: "Text" });
  for (const id of ["adrift", "btb", "journal"] as const) {
    const input = { config, lang, skin: { ...skin, id }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame };
    const { chestUi } = await buildPackFiles(input, true);
    expect(chestUi, id).toHaveProperty("tzgq_quest_book");
    await expect(buildPackFiles(input), id).rejects.toThrow();
  }
});

it("exports nothing new without recipes", async () => {
  const { files, raw, read } = await build("adrift", loadSampleConfig());
  expect([...files.keys()].filter(path => path.includes("/recipe/"))).toEqual([]);
  expect(Object.keys(raw).filter(key => key.startsWith("detail_recipes_"))).toEqual([]);
  expect(read("Quests_RP/texts/en_US.lang")).not.toMatch(/\.recipe\./);
});

it("writes the station and the materials in every language", async () => {
  const recipe: Recipe = { ...filled("crafting"), shapeless: true };
  recipe.inputs[4] = cell("coal,charcoal");
  recipe.inputs[8] = { ...cell("diamond"), textKey: "gem" };
  recipe.output = { ...cell("iron_block"), textKey: "result" };
  const { read } = await build("adrift", sample([recipe]), { gem: "Shiny Gem", result: "Big Block" });
  const text = (locale: string, part: string) => new RegExp(`^tzgq\\.detail\\..+\\.recipe\\.0\\.${part}=(.*)$`, "m").exec(read(`Quests_RP/texts/${locale}.lang`))![1].trim();
  expect(text("en_US", "title")).toBe("Crafting Table (shapeless): Big Block");
  expect(text("en_US", "materials")).toBe("Iron Ingot ×7, Coal or similar ×1, Shiny Gem ×1");
  expect(text("zh_CN", "materials")).toMatch(/^铁锭 ×7、煤炭等 ×1、/);
  for (const locale of gameLocales) {
    expect(text(locale, "title"), locale).toContain("Big Block");
    expect(text(locale, "materials"), locale).toContain("×7");
  }
});

it("shortens a materials line that needs more than two rows", () => {
  const recipe = { ...blankRecipe("long"), inputs: Array.from({ length: 9 }, (_, i) => cell("mod:item_" + i)) };
  const line = recipeMaterialsText(recipe, "en_US", entry => "A rather long name " + entry.items[0].itemId.slice(-1));
  expect(line).toMatch(/…$/);
  expect(line.match(/×1/g)!.length).toBeLessThan(5);
});

it("counts equal ingredients together and keeps cells when the station changes", () => {
  const recipe = withCell(withCell(blankRecipe("a"), 0, cell("stick")), 5, cell("stick", 2));
  expect(recipeMaterials(recipe).map(entry => entry.count)).toEqual([3]);
  expect(withStation(withCell(blankRecipe("b"), 4, cell("iron_ore")), "furnace").inputs).toEqual([cell("iron_ore"), cell("coal")]);
  expect(withStation(recipe, "furnace").inputs).toEqual([cell("stick"), cell("stick", 2)]);
  expect(withStation({ ...recipe, shapeless: true }, "anvil").shapeless).toBeUndefined();
  expect(withStation(filled("furnace"), "smithing").inputs).toEqual([cell("iron_ingot"), cell("iron_ingot"), null]);
  expect(missingCells(blankRecipe("a"))).toEqual([0, "output"]);
  expect(missingCells(blankRecipe("a", "brewing"))).toEqual([0, 1, "output"]);
  expect(recipeStations.flatMap(station => missingCells(filled(station)))).toEqual([]);
});

it("reports incomplete recipes and too many of them", () => {
  const check = (recipes: Recipe[]) => {
    const config = sample(recipes), { lang, skin } = withLang(config);
    expect(questConfigSchema.safeParse(config).success).toBe(true);
    return validate(config, { lang, skin, siteLocale: "en_US" }).filter(issue => issue.code.startsWith("recipe.")).map(issue => [issue.code, issue.loc?.field]);
  };
  expect(check([filled("anvil")])).toEqual([]);
  expect(blankRecipe("b", "furnace").inputs).toEqual([null, cell("coal")]);
  expect(check([filled("anvil"), blankRecipe("b", "furnace")])).toEqual([["recipe.input", "recipes.1"], ["recipe.output", "recipes.1"]]);
  expect(check(recipeStations.slice(0, 5).map(filled))).toEqual([["recipe.limit", "recipes"]]);
  expect(check([withCell(filled("furnace"), 0, cell("a,b,c,d,e,f,g,h,i"))])).toEqual([["recipe.items", "recipes.0"]]);
});

it("copies addon icons without making the addon a requirement", () => {
  const resources: ImportedResources = { "mod:gem": { kind: "item", id: "mod:gem", packs: [{ name: "Mod", uuid: "mod" }], names: {} } };
  const config = sample([withCell(filled("furnace"), 0, cell("mod:gem"))]);
  expect([...usedImportedResources(config, resources).keys()]).toEqual(["mod:gem"]);
  expect(chapterRequirements(config, resources)).toEqual({});
  expect(usedImportedResources(withoutRecipes(config), resources).size).toBe(0);
  const plain = loadSampleConfig();
  expect(withoutRecipes(plain)).toBe(plain);
});

it("collects vanilla icons, with every alternative for the carousel", () => {
  const config = sample([withCell(filled("furnace"), 1, cell("dried_kelp_block,lava_bucket"))]);
  expect(usedVanillaIcons(config).has("minecraft:dried_kelp_block")).toBe(true);
  expect([...carouselReleaseIds(config)]).toEqual(expect.arrayContaining(["minecraft:dried_kelp_block", "minecraft:lava_bucket"]));
});
