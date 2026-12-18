import { z } from "zod";
import type { ImportedResources } from "../editor/mainPack";
import catalog from "../editor/officialCatalog.generated.json";
import { siteLanguages, type SiteLocale } from "../i18n/registry";
import { isConfigId, isResourceId } from "./ids";

const ingredient = z.object({
  itemId: z.string().refine(isResourceId),
  data: z.number().int().min(0).max(32767).optional(),
}).strict();

const locale = z.custom<SiteLocale>(key => siteLanguages.some(row => row.id === key));
const name = z.string().refine(text => [...text].length <= 48 && !/[\x00-\x1f\x7f]/.test(text));

export const bookItemSchema = z.object({
  name: z.record(locale, name).optional(),
  icon: z.string().refine(id => isResourceId(id) || isConfigId(id)).optional(),
  glint: z.boolean().optional(),
  recipe: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }).strict(),
    z.object({ kind: z.literal("shapeless"), ingredients: z.array(ingredient).min(1).max(9) }).strict(),
    z.object({ kind: z.literal("shaped"), pattern: z.array(ingredient.nullable()).length(9).refine(cells => cells.some(Boolean)) }).strict(),
  ]).optional(),
  unlock: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("always") }).strict(),
    z.object({ kind: z.literal("items"), items: z.array(ingredient).min(1).max(8) }).strict(),
  ]).optional(),
  packIcon: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("book") }).strict(),
    z.object({ kind: z.literal("upload"), asset: z.string().refine(isConfigId) }).strict(),
  ]).optional(),
}).strict();

export type BookItem = z.infer<typeof bookItemSchema>;
export type BookIngredient = z.infer<typeof ingredient>;

export function knownBookItem(id: string, resources?: ImportedResources) {
  const kind = resources?.[id]?.kind;
  return Object.hasOwn(catalog.items, id) || kind === "item" || kind === "block";
}

export function bookMaterials(book: BookItem) {
  if (book.recipe?.kind === "none") return [];
  const recipe = book.recipe?.kind === "shaped"
    ? book.recipe.pattern.filter((cell): cell is BookIngredient => cell !== null)
    : book.recipe?.ingredients ?? [];
  return [...recipe, ...(book.unlock?.kind === "items" ? book.unlock.items : [])];
}
