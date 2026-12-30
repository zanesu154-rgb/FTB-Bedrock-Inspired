import { z } from "zod";
import { isConfigId, isLangKey, isResourceId } from "./ids";

/** Recipes stand in quests and in guides, so their shape has a file of its own. */
const configId = z.string().refine(isConfigId);
const langKey = z.string().refine(isLangKey);
const resourceId = z.string().refine(isResourceId);

export const recipeStations = ["crafting", "furnace", "smithing", "anvil", "grindstone", "brewing"] as const;
const recipeCell = z.object({
  /** Several items can stand in for each other; their icons rotate. */
  items: z.array(z.object({ itemId: resourceId,
    /** What is in a potion bottle, as brewing recipes name it: "swiftness", "long_swiftness" (src/schema/potions.ts). */
    potion: z.string().regex(/^[a-z0-9_]+$/).optional() }).strict()).min(1),
  count: z.number().int().min(1).max(64).optional(),
  textKey: langKey.optional(),
}).strict();
/** What is in a tank of a custom station: "water", "lava" or a picture of the author's. */
const recipeFluid = z.object({ picture: configId, textKey: langKey.optional(), /** In mB. */ amount: z.number().int().min(1).max(1_000_000_000).optional() }).strict();
/** Shown to players only: it never makes anything craftable (docs/spec/recipe-display.md). */
export const recipe = z.object({
  id: configId, station: z.enum([...recipeStations, "custom"]),
  /** Which of the project's own stations, for "custom" (docs/spec/custom-stations.md). */
  stationId: configId.optional(),
  /** One entry per input of the station (src/schema/recipe.ts). */
  inputs: z.array(recipeCell.nullable()), output: recipeCell.nullable(),
  /** What a custom station makes besides `output`, one entry per further output slot. */
  moreOutputs: z.array(recipeCell.nullable()).min(1).optional(),
  /** One entry per tank of a custom station. */
  fluids: z.array(recipeFluid.nullable()).min(1).optional(),
  shapeless: z.literal(true).optional(),
  /** The author's own words under the picture, instead of the list of materials. */
  textKey: langKey.optional(),
  /** Other inputs that make the same thing at the same station. The picture takes turns showing them. */
  ways: z.array(z.array(recipeCell.nullable())).min(1).optional(),
}).strict();

export type RecipeStation = (typeof recipeStations)[number];
export type RecipeFluid = z.infer<typeof recipeFluid>;
export type RecipeCell = z.infer<typeof recipeCell>;
export type Recipe = z.infer<typeof recipe>;
