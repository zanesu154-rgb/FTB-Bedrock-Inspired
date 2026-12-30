import { message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import type { Recipe, RecipeCell, RecipeFluid } from "../schema/quest";
import { isBuiltinFluid } from "../schema/station";
import { recipeMaterials } from "../schema/recipe";
import { structureMaterials } from "../schema/questStructures";
import type { QuestStructure } from "../schema/structureShape";
import { wrapTooltipText } from "./tooltipText";

/** Width of a recipe beside the description: the widest station picture is 152. */
export const RECIPE_WIDTH = 155;
export const MATERIAL_SCALE = 0.8;
const MATERIAL_LINES = 2;

type CellName = (cell: RecipeCell) => string;

/** "Crafting Table" or the name of a custom station, with the author's own name for the result, such as which potion is brewed. */
export function recipeTitle(recipe: Recipe, locale: SiteLocale, name: CellName, custom?: string) {
  const station = recipe.station === "custom" ? custom ?? "" : message(locale, "ui.recipe.station." + recipe.station);
  const title = recipe.shapeless ? message(locale, "ui.recipe.shapelessTitle", { station }) : station;
  // Only a name the picture cannot tell apart is worth the room.
  return recipe.output?.textKey || recipe.output?.items[0].potion ? message(locale, "ui.recipe.titleItem", { station: title, item: name(recipe.output) }) : title;
}

/** "Water 1000 mB". A liquid without a name of its own is only drawn. */
export function fluidText({ picture, amount }: RecipeFluid, locale: SiteLocale, own?: string) {
  const name = own?.trim() || (isBuiltinFluid(picture) ? message(locale, "ui.fluid." + picture) : "");
  return name && amount ? `${name} ${amount} mB` : name;
}

/** Whole parts in two lines. What does not fit is cut, ending in "…". */
function twoLines(parts: string[], glue: string) {
  const width = RECIPE_WIDTH / MATERIAL_SCALE;
  let shown = parts.length;
  const text = () => parts.slice(0, shown).join(glue).trimEnd() + (shown < parts.length ? "…" : "");
  while (shown > 1 && wrapTooltipText(text(), width).split("\n").length > MATERIAL_LINES) shown--;
  return text();
}
const oneText = (own: string) => twoLines([...own.trim().replace(/\s*[\r\n]+\s*/g, " ")], "");

/** The line under a block picture: the author's own text, or the blocks and their numbers. */
export const structureText = (part: QuestStructure, locale: SiteLocale, name: (id: string) => string, own?: string) => own?.trim() ? oneText(own)
  : twoLines(structureMaterials(part).map(({ id, count }) => `${name(id)} ×${count}`), message(locale, "validation.separator"));

/** The line under the picture: the author's own text, or the materials. What does not fit in two lines is cut, ending in "…". */
export function recipeMaterialsText(recipe: Recipe, locale: SiteLocale, name: CellName, own?: string, fluids: string[] = []) {
  const separator = message(locale, "validation.separator");
  if (own?.trim()) return oneText(own);
  return twoLines([...recipeMaterials(recipe).map(({ cell, count, varies }) =>
    `${varies ? message(locale, "ui.recipe.orSimilar", { item: name(cell) }) : name(cell)} ×${count}`), ...fluids], separator);
}
