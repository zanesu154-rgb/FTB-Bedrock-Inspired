import { beforeAll, expect, it } from "vitest";
import { pngSize } from "../../src/editor/nineSlice";
import { buildPackFiles, type PackInput } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { siteLanguages } from "../../src/i18n/registry";
import type { BookItem } from "../../src/schema/bookItem";
import { parseLang } from "../../src/schema/lang";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, withLang } from "../helpers";

const item = "Quests_BP/items/quest_book.json";
const recipe = "Quests_BP/recipes/quest_book.json";
const atlas = "Quests_RP/textures/item_texture.json";
const packIcons = ["Quests_BP/pack_icon.png", "Quests_RP/pack_icon.png"];
const langPath = (locale: string) => `Quests_RP/texts/${locale}.lang`;
const png = (size: number) => encodePNG(new Uint8Array(size * size * 4).fill(255), size, size);
const bookArt = png(16);
const packArt = png(64);
const config = minimal();
const gemPack = { name: "Gems", uuid: "12345678-1111-4111-8111-111111111111", version: [1, 0, 0] as [number, number, number] };
const input: PackInput = {
  ...withLang(config), config, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  uploads: new Map([["cover", bookArt], ["badge", packArt]]),
  releaseIcons: new Map([["minecraft:written_book", packArt], ["minecraft:diamond", packArt]]),
  importedResources: {
    "extra:gem": { kind: "item", id: "extra:gem", names: { en_US: "Gem" }, packs: [gemPack],
      icon: { url: "data:image/png;base64," + Buffer.from(packArt).toString("base64"), path: "textures/items/gem" } },
  },
  copyImportedTextures: true,
  confirmOverLimit: true,
};

type Files = Map<string, Uint8Array>;
let original: Files;
beforeAll(async () => {
  original = (await buildPackFiles(input)).files;
});

const text = (files: Files, path: string) => new TextDecoder().decode(files.get(path));
const json = (files: Files, path: string) => JSON.parse(text(files, path));

// Compare additions, deletions and byte-level edits, including generated scripts and UI files.
async function changedOnly(bookItem: BookItem, expected: string[], required = false) {
  const { files } = await buildPackFiles({
    ...input, config: { ...config, bookItem, addonDependencyMode: required ? "required" : "optional" },
  });
  const all = new Set([...files.keys(), ...original.keys()]);
  const changed = [...all].filter(path => {
    const before = original.get(path), after = files.get(path);
    return !before || !after || !Buffer.from(before).equals(after);
  });
  expect(changed.sort()).toEqual([...expected].sort());
  return files;
}

it("writes each book name to its own language and leaves missing names at their localized defaults", async () => {
  const locales = siteLanguages.map(row => row.id);
  expect(locales).toHaveLength(8);
  const name = Object.fromEntries(locales.map(locale => [locale, "Journal " + locale]));
  const files = await changedOnly({ name }, locales.map(langPath));
  for (const locale of locales) {
    const path = langPath(locale);
    expect(parseLang(text(files, path))).toEqual({
      ...parseLang(text(original, path)), "tzgq.ui.book": name[locale],
    });
  }
  const sparse = await changedOnly({ name: { en_US: "Journal" } }, [langPath("en_US")]);
  expect(parseLang(text(sparse, langPath("en_US")))["tzgq.ui.book"]).toBe("Journal");
});

it("adds glint without changing the book identifier, components or scripts", async () => {
  const files = await changedOnly({ glint: true }, [item]);
  const expected = json(original, item);
  expected["minecraft:item"].components["minecraft:glint"] = true;
  expect(json(files, item)).toEqual(expected);
});

it("changes only the item atlas for vanilla art and copies just the selected custom PNG", async () => {
  const vanilla = await changedOnly({ icon: "minecraft:diamond" }, [atlas]);
  expect(json(vanilla, atlas).texture_data.tzgq_quest_book.textures).toBe("textures/items/diamond");
  for (const [icon, texture, bytes] of [
    ["cover", "textures/items/tzgq_quest_book", bookArt],
    ["extra:gem", "textures/tzgq/imported/item/extra/gem", packArt],
  ] as const) {
    const file = `Quests_RP/${texture}.png`;
    const files = await changedOnly({ icon }, [atlas, file]);
    expect(json(files, atlas).texture_data.tzgq_quest_book.textures).toBe(texture);
    expect(files.get(file)).toEqual(bytes);
  }
});

it("replaces both pack icons without replacing the book texture", async () => {
  const uploaded = await changedOnly({ packIcon: { kind: "upload", asset: "badge" } }, packIcons);
  const generated = await changedOnly({ packIcon: { kind: "book" } }, packIcons);
  for (const path of packIcons) {
    expect(uploaded.get(path)).toEqual(packArt);
    expect(pngSize(generated.get(path)!)).toEqual([128, 128]);
  }
  expect(generated.get(packIcons[0])).toEqual(generated.get(packIcons[1]));
});

it("can remove, replace or unlock just the crafting recipe", async () => {
  const gem = { itemId: "minecraft:diamond" };
  const none = await changedOnly({ recipe: { kind: "none" } }, [recipe]);
  expect(none.has(recipe)).toBe(false);
  const shapeless = await changedOnly({ recipe: { kind: "shapeless", ingredients: [gem] } }, [recipe]);
  expect(json(shapeless, recipe)["minecraft:recipe_shapeless"].ingredients).toEqual([{ item: gem.itemId }]);
  const pattern = [null, null, null, null, gem, null, null, null, null];
  const shaped = await changedOnly({ recipe: { kind: "shaped", pattern } }, [recipe]);
  expect(json(shaped, recipe)["minecraft:recipe_shaped"].pattern).toEqual(["A"]);
  const always = await changedOnly({ unlock: { kind: "always" } }, [recipe]);
  expect(json(always, recipe)["minecraft:recipe_shapeless"].unlock).toEqual({ context: "AlwaysUnlocked" });
  const items = await changedOnly({ unlock: { kind: "items", items: [gem] } }, [recipe]);
  expect(json(items, recipe)["minecraft:recipe_shapeless"].unlock).toEqual([{ item: gem.itemId }]);
});

it("tracks add-on ingredients and unlocks without exporting their unused artwork", async () => {
  const gem = { itemId: "extra:gem", data: 2 };
  const manifest = "Quests_BP/manifest.json";
  const cases: BookItem[] = [
    { recipe: { kind: "shapeless", ingredients: [gem] } },
    { unlock: { kind: "items", items: [gem] } },
  ];
  for (const book of cases) {
    const optional = await changedOnly(book, [recipe]);
    const required = await changedOnly(book, [recipe, manifest], true);
    expect(json(required, manifest).dependencies).toContainEqual({ uuid: gemPack.uuid, version: gemPack.version });
    const output = json(optional, recipe)["minecraft:recipe_shapeless"];
    expect(book.recipe ? output.ingredients : output.unlock).toEqual([{ item: gem.itemId, data: gem.data }]);
  }
});
