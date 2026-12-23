import { carouselKey } from "./anyOf";
import type { Quest, QuestConfig, Recipe, RecipeCell, RecipeStation } from "./quest";

export const RECIPE_LIMIT = 4;
export const RECIPE_CELL_LIMIT = 8;

type Point = readonly [x: number, y: number];
export type StationLayout = {
  /** File in textures/tzgq/recipe. */
  art: string;
  size: readonly [width: number, height: number];
  /** Top left of the 16×16 icon of each input. A brewing stand shows its potion in all three bottles. */
  inputs: readonly (readonly Point[])[];
  output: Point;
  required: readonly number[];
  /** Block shown in the station picker. */
  block: string;
};

const grid = [1, 19, 37].flatMap(y => [1, 19, 37].map(x => [[x, y]] as const));
const furnace = { art: "furnace", size: [82, 54], inputs: [[[1, 1]], [[1, 37]]], output: [61, 19], required: [0] } as const;

export const stationLayouts: Record<RecipeStation, StationLayout> = {
  // Any one cell will do, so none is required by itself.
  crafting: { art: "crafting", size: [116, 54], inputs: grid, output: [95, 19], required: [], block: "minecraft:crafting_table" },
  furnace: { ...furnace, block: "minecraft:furnace" },
  blast_furnace: { ...furnace, block: "minecraft:blast_furnace" },
  smoker: { ...furnace, block: "minecraft:smoker" },
  smithing: { art: "smithing", size: [108, 58], inputs: [[[1, 41]], [[19, 41]], [[37, 41]]], output: [91, 41], required: [1, 2], block: "minecraft:smithing_table" },
  anvil: { art: "anvil", size: [134, 57], inputs: [[[10, 40]], [[59, 40]]], output: [117, 40], required: [0], block: "minecraft:anvil" },
  grindstone: { art: "grindstone", size: [116, 56], inputs: [[[19, 4]], [[19, 25]]], output: [99, 19], required: [0], block: "minecraft:grindstone" },
  brewing: { art: "brewing", size: [148, 60], inputs: [[[63, 2]], [[40, 36], [63, 43], [86, 36]], [[1, 2]]], output: [131, 22], required: [0, 1], block: "minecraft:brewing_stand" },
  cartography: { art: "cartography", size: [152, 55], inputs: [[[1, 1]], [[1, 38]]], output: [131, 25], required: [0], block: "minecraft:cartography_table" },
};

export const recipeArt = (station: RecipeStation) => `textures/tzgq/recipe/${stationLayouts[station].art}`;

/** Where an item sits in a recipe: an input number, or "output". */
export type CellSlot = number | "output";

export const cellAt = (recipe: Recipe, slot: CellSlot) => slot === "output" ? recipe.output : recipe.inputs[slot] ?? null;

export function withCell(recipe: Recipe, slot: CellSlot, cell: RecipeCell | null): Recipe {
  if (slot === "output") return { ...recipe, output: cell };
  return { ...recipe, inputs: stationLayouts[recipe.station].inputs.map((_, i) => i === slot ? cell : recipe.inputs[i] ?? null) };
}

export function blankRecipe(id: string, station: RecipeStation = "crafting"): Recipe {
  return { id, station, inputs: stationLayouts[station].inputs.map(() => null), output: null };
}

/** Changes the station and keeps what still has a place: cells stay put unless the 3×3 grid is involved. */
export function withStation(recipe: Recipe, station: RecipeStation): Recipe {
  if (recipe.station === station) return recipe;
  const places = stationLayouts[station].inputs.length;
  const cells = recipe.station === "crafting" ? recipe.inputs.filter(Boolean) : recipe.inputs;
  const { shapeless: _shapeless, ...rest } = recipe;
  return { ...rest, station, inputs: Array.from({ length: places }, (_, i) => cells[i] ?? null) };
}

export function recipeCells(recipe: Recipe): RecipeCell[] {
  return [...recipe.inputs, recipe.output].filter(cell => cell !== null);
}

export const questCells = (quest: Pick<Quest, "recipes">) => (quest.recipes ?? []).flatMap(recipeCells);

export const cellItems = (cell: RecipeCell) => [...new Set(cell.items.map(item => item.itemId))];

export const cellCarousel = (cell: RecipeCell) => {
  const ids = cellItems(cell);
  return ids.length > 1 ? { kind: "item" as const, ids } : undefined;
};

export const cellCarouselKey = (cell: RecipeCell) => {
  const members = cellCarousel(cell);
  return members && carouselKey(members.kind, members.ids);
};

/** Places the recipe still needs, in reading order. An empty grid needs its first cell. */
export function missingCells(recipe: Recipe): CellSlot[] {
  const missing: CellSlot[] = stationLayouts[recipe.station].required.filter(i => !recipe.inputs[i]);
  if (recipe.station === "crafting" && !recipe.inputs.some(Boolean)) missing.push(0);
  if (!recipe.output) missing.push("output");
  return missing;
}

/** The inputs written under the picture: equal ones are counted together. */
export function recipeMaterials(recipe: Recipe) {
  const merged = new Map<string, { cell: RecipeCell; count: number }>();
  for (const cell of recipe.inputs) {
    if (!cell) continue;
    const key = JSON.stringify([cell.textKey ?? "", cellItems(cell)]);
    const entry = merged.get(key);
    if (entry) entry.count += cell.count ?? 1;
    else merged.set(key, { cell, count: cell.count ?? 1 });
  }
  return [...merged.values()];
}

/** Recipes only show items, so their addons are not something a chapter or pack needs. */
export function withoutRecipes(config: QuestConfig): QuestConfig {
  if (!config.campaigns.some(campaign => campaign.quests.some(quest => quest.recipes)) &&
    !config.bounties?.some(board => board.pools.some(pool => pool.bounties.some(offer => offer.recipes)))) return config;
  const strip = <T extends { recipes?: unknown }>({ recipes: _recipes, ...rest }: T) => rest;
  return {
    ...config,
    campaigns: config.campaigns.map(campaign => ({ ...campaign, quests: campaign.quests.map(strip) })),
    ...(config.bounties ? { bounties: config.bounties.map(board => ({ ...board,
      pools: board.pools.map(pool => ({ ...pool, bounties: pool.bounties.map(strip) })) })) } : {}),
  } as QuestConfig;
}
