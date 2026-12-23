import type { Quest, QuestConfig, Recipe, RecipeCell, RecipeStation } from "./quest";

export const RECIPE_LIMIT = 4;
export const RECIPE_CELL_LIMIT = 8;
/** Icon carousels hold 16 frames. */
export const RECIPE_WAY_LIMIT = 16;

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

export const stationLayouts: Record<RecipeStation, StationLayout> = {
  // Any one cell will do, so none is required by itself.
  crafting: { art: "crafting", size: [116, 54], inputs: grid, output: [95, 19], required: [], block: "minecraft:crafting_table" },
  // Blast furnaces and smokers look the same, so they are shown as a furnace.
  furnace: { art: "furnace", size: [82, 54], inputs: [[[1, 1]], [[1, 37]]], output: [61, 19], required: [0], block: "minecraft:furnace" },
  smithing: { art: "smithing", size: [108, 58], inputs: [[[1, 41]], [[19, 41]], [[37, 41]]], output: [91, 41], required: [1, 2], block: "minecraft:smithing_table" },
  anvil: { art: "anvil", size: [134, 57], inputs: [[[10, 40]], [[59, 40]]], output: [117, 40], required: [0], block: "minecraft:anvil" },
  grindstone: { art: "grindstone", size: [116, 56], inputs: [[[19, 4]], [[19, 25]]], output: [99, 19], required: [0], block: "minecraft:grindstone" },
  brewing: { art: "brewing", size: [148, 60], inputs: [[[63, 2]], [[40, 36], [63, 43], [86, 36]], [[1, 2]]], output: [131, 22], required: [0, 1], block: "minecraft:brewing_stand" },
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
  return { id, station, inputs: withFuel(station, stationLayouts[station].inputs.map(() => null)), output: null };
}

type Inputs = Recipe["inputs"];
/** Every set of inputs, the main one first. */
export const recipeWays = (recipe: Recipe): Inputs[] => [recipe.inputs, ...recipe.ways ?? []];

export function withWays(recipe: Recipe, [inputs, ...ways]: Inputs[]): Recipe {
  const { ways: _ways, ...rest } = recipe;
  return { ...rest, inputs, ...(ways.length ? { ways } : {}) };
}

/** One way as a recipe of its own, for editing and for listing its materials. */
export const singleWay = (recipe: Recipe, way: number): Recipe => withWays(recipe, [recipeWays(recipe)[way] ?? recipe.inputs]);

/** Fuel is rarely the point of a recipe, so an empty fuel slot starts with coal. Authors can change or clear it. */
export const withFuel = (station: RecipeStation, inputs: Inputs): Inputs =>
  station === "furnace" && !inputs[1] ? [inputs[0] ?? null, { items: [{ itemId: "minecraft:coal" }] }] : inputs;

/** Changes the station and keeps what still has a place: cells stay put unless the 3×3 grid is involved. */
export function withStation(recipe: Recipe, station: RecipeStation): Recipe {
  if (recipe.station === station) return recipe;
  const places = stationLayouts[station].inputs.length;
  const { shapeless: _shapeless, ...rest } = recipe;
  return withWays({ ...rest, station }, recipeWays(recipe).map(inputs => {
    const cells = recipe.station === "crafting" ? inputs.filter(Boolean) : inputs;
    return withFuel(station, Array.from({ length: places }, (_, i) => cells[i] ?? null));
  }));
}

export function recipeCells(recipe: Recipe): RecipeCell[] {
  return [...recipeWays(recipe).flat(), recipe.output].filter(cell => cell !== null);
}

/** Everything in the recipes that has a text of its own. */
export const recipeTextKeys = (quest: Pick<Quest, "recipes">) =>
  (quest.recipes ?? []).flatMap(recipe => [recipe, ...recipeCells(recipe)]).flatMap(entry => entry.textKey ?? []);

export const questCells = (quest: Pick<Quest, "recipes">) => (quest.recipes ?? []).flatMap(recipeCells);
/** The cells drawn when nothing rotates. */
export const shownCells = (quest: Pick<Quest, "recipes">) => (quest.recipes ?? []).flatMap(recipe => recipeCells(singleWay(recipe, 0)));

/** Names one picture: the item, and for a filled bottle its potion ("minecraft:potion@swiftness"). */
export const itemKey = ({ itemId, potion }: RecipeCell["items"][number]) => potion ? `${itemId}@${potion}` : itemId;
export function itemOf(key: string): RecipeCell["items"][number] {
  const [itemId, potion] = key.split("@");
  return potion ? { itemId, potion } : { itemId };
}

export const cellItems = (cell: RecipeCell) => [...new Set(cell.items.map(itemKey))];

/** Pictures that take turns in one slot. An empty string is an empty slot. */
export type SlotCarousel = { kind: "item"; ids: string[]; slots?: true };

/**
 * What rotates in a slot. With several ways, a slot that differs between them has one frame per way, so all such
 * slots change together. Other slots rotate only through items that can stand in for each other.
 */
export function slotCarousel(recipe: Recipe, slot: CellSlot): SlotCarousel | undefined {
  const cell = cellAt(recipe, slot);
  const ways = recipeWays(recipe).slice(0, RECIPE_WAY_LIMIT);
  if (slot !== "output" && ways.some(inputs => JSON.stringify(inputs[slot] ?? null) !== JSON.stringify(cell))) {
    return { kind: "item", slots: true, ids: ways.map((inputs, i) => {
      const items = inputs[slot]?.items ?? [];
      return items.length ? itemKey(items[i % items.length]) : "";
    }) };
  }
  const ids = cell ? cellItems(cell) : [];
  return ids.length > 1 ? { kind: "item", ids } : undefined;
}

export const recipeCarousels = (recipe: Recipe): SlotCarousel[] =>
  [...recipe.inputs.keys(), "output" as const].flatMap(slot => slotCarousel(recipe, slot) ?? []);
export const questSlotCarousels = (quest: Pick<Quest, "recipes">) => (quest.recipes ?? []).flatMap(recipeCarousels);

/** Places a way still needs, in reading order. An empty grid needs its first cell. */
export function missingCells(recipe: Recipe): CellSlot[] {
  const missing: CellSlot[] = [...new Set(recipeWays(recipe).flatMap(inputs => [
    ...stationLayouts[recipe.station].required.filter(i => !inputs[i]),
    ...(recipe.station === "crafting" && !inputs.some(Boolean) ? [0] : []),
  ]))];
  if (!recipe.output) missing.push("output");
  return missing;
}

/** The inputs written under the picture: equal ones are counted together. Several ways are written as the first one. */
export function recipeMaterials(recipe: Recipe) {
  const merged = new Map<string, { cell: RecipeCell; count: number; varies: boolean }>();
  recipe.inputs.forEach((cell, i) => {
    if (!cell) return;
    const carousel = slotCarousel(recipe, i);
    const key = JSON.stringify([cell.textKey ?? "", carousel?.ids ?? cellItems(cell)]);
    const entry = merged.get(key);
    if (entry) entry.count += cell.count ?? 1;
    else merged.set(key, { cell, count: cell.count ?? 1, varies: !!carousel });
  });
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
