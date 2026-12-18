import { z } from "zod";
import type { ImportedResources } from "../editor/mainPack";
import { uiText } from "../i18n/messages";
import { knownBookItem, type BookIngredient, type BookItem } from "../schema/bookItem";

export const BOOK_RECIPE = "Quests_BP/recipes/quest_book.json";
const shaped = "minecraft:recipe_shaped";
const shapeless = "minecraft:recipe_shapeless";

function ingredient({ itemId: item, data }: BookIngredient) {
  return data === undefined ? { item } : { item, data };
}

function shape(grid: (BookIngredient | null)[]) {
  const symbols = new Map<string, string>();
  const key: Record<string, ReturnType<typeof ingredient>> = {};
  const rows = ["", "", ""];
  let left = 3, right = 0;
  for (const [i, cell] of grid.entries()) {
    const row = Math.floor(i / 3);
    if (!cell) {
      rows[row] += " ";
      continue;
    }
    left = Math.min(left, i % 3);
    right = Math.max(right, i % 3);
    const value = ingredient(cell);
    const id = JSON.stringify(value);
    if (!symbols.has(id)) {
      const symbol = "ABCDEFGHI"[symbols.size];
      key[symbol] = value;
      symbols.set(id, symbol);
    }
    rows[row] += symbols.get(id);
  }
  // Preserve blank rows and columns inside the bounding box.
  while (rows.length && !rows[0].trim()) rows.shift();
  while (rows.length && !rows.at(-1)?.trim()) rows.pop();
  return { pattern: rows.map(row => row.slice(left, right + 1)), key };
}

export function applyBookRecipe(files: Map<string, Uint8Array>, { recipe, unlock }: BookItem) {
  if (!recipe && !unlock) return;
  if (recipe?.kind === "none") {
    files.delete(BOOK_RECIPE);
    return;
  }
  const source = files.get(BOOK_RECIPE);
  if (!source) throw Error(uiText("error.selfCheck.102", { p0: BOOK_RECIPE }));
  const template = JSON.parse(new TextDecoder().decode(source));
  const { ingredients, ...common } = template[shapeless];
  if (unlock) common.unlock = unlock.kind === "always" ? { context: "AlwaysUnlocked" } : unlock.items.map(ingredient);
  const content = recipe?.kind === "shaped"
    ? { [shaped]: { ...common, ...shape(recipe.pattern) } }
    : { [shapeless]: { ...common, ingredients: recipe?.ingredients.map(ingredient) ?? ingredients } };
  const out = { format_version: template.format_version, ...content };
  files.set(BOOK_RECIPE, new TextEncoder().encode(JSON.stringify(out, null, 2) + "\n"));
}

// Validate the emitted Bedrock objects, not just the source project.
const entry = z.object({ item: z.string(), data: z.number().int().min(0).max(32767).optional() });
const unlock = z.union([z.object({ context: z.literal("AlwaysUnlocked") }), z.array(entry).min(1).max(8)]);
const result = z.object({ item: z.literal("tzgq:quest_book"), count: z.literal(1) });
const emitted = z.union([
  z.object({ format_version: z.string(), [shapeless]: z.object({ result, unlock, ingredients: z.array(entry).min(1).max(9) }) }).strict(),
  z.object({ format_version: z.string(), [shaped]: z.object({
    result, unlock, pattern: z.array(z.string().regex(/^[ A-I]{1,3}$/)).min(1).max(3), key: z.record(entry),
  }) }).strict(),
]);

export function checkBookRecipe(value: unknown, resources?: ImportedResources): string[] {
  const parsed = emitted.safeParse(value);
  const invalid = () => [uiText("ui.bookItem.invalidRecipe")];
  if (!parsed.success) return invalid();
  const recipe = parsed.data;
  let ingredients;
  if (shaped in recipe) {
    const { pattern, key } = recipe[shaped];
    const symbols = new Set(pattern.join("").replaceAll(" ", ""));
    if (!symbols.size || pattern.some(row => row.length !== pattern[0].length) ||
        Object.keys(key).length !== symbols.size || [...symbols].some(symbol => !Object.hasOwn(key, symbol))) return invalid();
    ingredients = Object.values(key);
  } else {
    ingredients = recipe[shapeless].ingredients;
  }
  const trigger = shaped in recipe ? recipe[shaped].unlock : recipe[shapeless].unlock;
  const ids = new Set([...ingredients, ...(Array.isArray(trigger) ? trigger : [])].map(ref => ref.item));
  return [...ids].filter(id => !knownBookItem(id, resources)).map(id => uiText("ui.bookItem.missingItem", { id }));
}
