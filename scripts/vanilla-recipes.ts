import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import catalog from "../src/editor/officialCatalog.generated.json";
import { resourceJson } from "../src/editor/textureAtlas";
import { packRecipe, readRecipes } from "../src/editor/recipeSource";
import { parseLang } from "../src/schema/lang";
import { languagePaths, revision } from "./name-shards";

// Usage: npx tsx scripts/vanilla-recipes.ts <bedrock-samples checkout at the locked revision>
const root = process.argv[2];
const folder = join(root, "behavior_pack/recipes");
const recipes = new Set<string>();
for (const file of (await readdir(folder, { recursive: true })).filter(name => name.endsWith(".json")).sort()) {
  for (const recipe of readRecipes(resourceJson(await readFile(join(folder, file), "utf8")))) {
    // Recipes of items the picker does not offer (experimental ones) would have no name or picture.
    const known = [...recipe.inputs, recipe.output].every(cell => !cell || cell.items.every(({ itemId }) => Object.hasOwn(catalog.items, itemId)));
    if (known) recipes.add(packRecipe(recipe));
  }
}

/** Potion types as recipes name them, and the language keys of their bottles. */
const potionKeys = {
  awkward: "awkward", mundane: "mundane", long_mundane: "mundane.extended", thick: "thick", swiftness: "moveSpeed", strength: "damageBoost",
  healing: "heal", harming: "harm", leaping: "jump", regeneration: "regeneration", poison: "poison", weakness: "weakness",
  slowness: "moveSlowdown", nightvision: "nightVision", invisibility: "invisibility", fire_resistance: "fireResistance",
  water_breathing: "waterBreathing", turtle_master: "turtleMaster", slow_falling: "slowFalling", wind_charged: "windCharged",
  weaving: "weaving", oozing: "oozing", infested: "infested", freezing: "freezing", wither: "wither",
};
const potions: Record<string, Record<string, string>> = {};
for (const path of languagePaths) {
  const locale = /(\w+)\.lang$/.exec(path)![1];
  const table = parseLang(await readFile(join(root, "resource_pack", path), "utf8"));
  for (const [type, key] of Object.entries(potionKeys)) {
    const name = table[`potion.${key}.name`]?.trim();
    if (name) (potions[type] ??= {})[locale] = name;
  }
}
await writeFile("src/editor/vanillaRecipes.generated.json", JSON.stringify({ revision, potions, recipes: [...recipes] }, null, 1) + "\n");
console.log(recipes.size, "recipes");
