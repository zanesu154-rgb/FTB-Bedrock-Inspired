import { message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import type { Recipe, RecipeCell } from "../schema/quest";
import { recipeMaterials } from "../schema/recipe";
import { wrapTooltipText } from "./tooltipText";

/** Width of a recipe beside the description: the widest station picture is 152. */
export const RECIPE_WIDTH = 155;
export const MATERIAL_SCALE = 0.8;
const MATERIAL_LINES = 2;

type CellName = (cell: RecipeCell) => string;

/** "Crafting Table", with the author's own name for the result, such as which potion is brewed. */
export function recipeTitle(recipe: Recipe, locale: SiteLocale, name: CellName) {
  const station = message(locale, "ui.recipe.station." + recipe.station);
  const title = recipe.shapeless ? message(locale, "ui.recipe.shapelessTitle", { station }) : station;
  // Only a name the picture cannot tell apart is worth the room.
  return recipe.output?.textKey || recipe.output?.items[0].potion ? message(locale, "ui.recipe.titleItem", { station: title, item: name(recipe.output) }) : title;
}

/** The materials line. What does not fit in two lines is left out, ending in "…". */
export function recipeMaterialsText(recipe: Recipe, locale: SiteLocale, name: CellName) {
  const separator = message(locale, "validation.separator");
  const width = RECIPE_WIDTH / MATERIAL_SCALE;
  const fits = (text: string) => wrapTooltipText(text, width).split("\n").length <= MATERIAL_LINES;
  const entries = recipeMaterials(recipe).map(({ cell, count, varies }) =>
    `${varies ? message(locale, "ui.recipe.orSimilar", { item: name(cell) }) : name(cell)} ×${count}`);
  let shown = entries.length;
  const text = () => entries.slice(0, shown).join(separator) + (shown < entries.length ? "…" : "");
  while (shown > 1 && !fits(text())) shown--;
  return text();
}
