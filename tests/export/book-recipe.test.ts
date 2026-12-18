import { expect, it } from "vitest";
import { applyBookRecipe, BOOK_RECIPE, checkBookRecipe } from "../../src/export/bookRecipe";
import { buildPackFiles, type PackInput } from "../../src/export/mcaddon";
import { selfCheck } from "../../src/export/selfCheck";
import { uiText } from "../../src/i18n/messages";
import type { BookItem } from "../../src/schema/bookItem";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, withLang } from "../helpers";

const book = { itemId: "minecraft:book" };
const gem = { itemId: "extra:gem", data: 0 };
const compass = { itemId: "minecraft:compass" };
const imported: PackInput["importedResources"] = {
  "extra:gem": { kind: "item", id: "extra:gem", names: { en_US: "Gem" }, packs: [{ name: "Extra" }] },
};

function recipe(options: BookItem) {
  const files = loadTemplate();
  applyBookRecipe(files, options);
  const bytes = files.get(BOOK_RECIPE);
  if (!bytes) return null;
  const doc = JSON.parse(new TextDecoder().decode(bytes));
  expect(checkBookRecipe(doc, imported)).toEqual([]);
  return doc;
}

it("keeps the exact original recipe when editing unrelated options and removes it for none", () => {
  const files = loadTemplate();
  const original = files.get(BOOK_RECIPE);
  applyBookRecipe(files, { glint: true });
  expect(files.get(BOOK_RECIPE)).toBe(original);
  expect(recipe({ recipe: { kind: "none" }, unlock: { kind: "always" } })).toBeNull();
});

it("keeps the default book and compass with a custom unlock and preserves ingredient data", () => {
  expect(recipe({ unlock: { kind: "items", items: [compass, gem] } })).toMatchSnapshot();
  expect(recipe({ recipe: { kind: "shapeless", ingredients: [book, gem, gem] },
    unlock: { kind: "always" } })).toMatchSnapshot();
});

it("crops the occupied rectangle without removing internal blanks or merging different data values", () => {
  expect(recipe({ recipe: { kind: "shaped", pattern: [
    null, null, null,
    null, gem, { ...gem, data: 2 },
    null, book, gem,
  ] } })).toMatchSnapshot();
  expect(recipe({ recipe: { kind: "shaped", pattern: [
    book, null, compass,
    null, null, null,
    gem, null, book,
  ] } })["minecraft:recipe_shaped"].pattern).toEqual(["A B", "   ", "C A"]);
  expect(recipe({ recipe: { kind: "shaped", pattern: Array.from({ length: 9 }, (_, data) => ({ ...gem, data })) } })
    ["minecraft:recipe_shaped"].pattern).toEqual(["ABC", "DEF", "GHI"]);
});

it("rejects missing or unused keys, blank grids and invalid item references including unlock items", () => {
  const file = recipe({ recipe: { kind: "shaped", pattern: [
    null, null, null,
    null, gem, null,
    null, null, null,
  ] } });
  const missing = (id: string) => uiText("ui.bookItem.missingItem", { id });
  expect(checkBookRecipe(file)).toEqual([missing("extra:gem")]);
  const body = file["minecraft:recipe_shaped"];
  body.unlock = [{ item: "minecraft:missing_book_ingredient" }];
  expect(checkBookRecipe(file, imported)).toEqual([missing("minecraft:missing_book_ingredient")]);
  for (const pattern of [["B"], [" "], ["AA", "A"], ["AAAA"]]) {
    body.pattern = pattern;
    expect(checkBookRecipe(file, imported)).toEqual([uiText("ui.bookItem.invalidRecipe")]);
  }
  body.pattern = ["A"];
  body.key.B = { item: "minecraft:book" };
  expect(checkBookRecipe(file, imported)).toEqual([uiText("ui.bookItem.invalidRecipe")]);
});

it("checks exported recipes and atlas references for invalid output", async () => {
  const config = minimal();
  const input: PackInput = { ...withLang(config), config, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame };
  const original = (await buildPackFiles(input)).files;
  const atlas = "Quests_RP/textures/item_texture.json";
  const name = "textures/items/tzgq_quest_book";
  const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
  original.set(atlas, json({ texture_data: { tzgq_quest_book: { textures: name } } }));
  original.set(BOOK_RECIPE, json({ format_version: "1.26.0", "minecraft:recipe_shaped": {
    result: { item: "tzgq:quest_book", count: 1 }, key: { A: { item: compass.itemId } }, pattern: ["B"], unlock: { context: "AlwaysUnlocked" },
  } }));
  const required = [...original.keys()].filter(path => path.startsWith("Quests_RP/textures/tzgq/") && path.endsWith(".png"))
    .map(path => path.slice("Quests_RP/".length));
  const problems = selfCheck(original, required, undefined, input);
  expect(problems).toContain(uiText("ui.bookItem.invalidRecipe"));
  expect(problems).toContain(uiText("ui.bookItem.missingTexture", { id: name }));
  const pack = "Quests_BP/pack_icon.png";
  config.bookItem = { recipe: { kind: "none" }, packIcon: { kind: "book" } };
  original.delete(pack);
  expect(selfCheck(original, required, undefined, input)).toContain(uiText("ui.bookItem.missingTexture", { id: pack }));
});
