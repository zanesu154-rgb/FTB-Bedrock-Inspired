import type { Quest, QuestConfig, Recipe, RecipeCell, RecipeFluid, RecipeStation, Station, StationTank } from "./quest";

export const RECIPE_LIMIT = 4;
export const RECIPE_CELL_LIMIT = 8;
/** Icon carousels hold 16 frames. */
export const RECIPE_WAY_LIMIT = 16;

type Point = readonly [x: number, y: number];
export type StationLayout = {
  /** File in textures/tzgq/recipe. */
  art: string;
  /** The author's own station, which is painted from parts instead. */
  custom?: Station;
  size: readonly [width: number, height: number];
  /** Top left of the 16×16 icon of each input. A brewing stand shows its potion in all three bottles. */
  inputs: readonly (readonly Point[])[];
  output?: Point;
  moreOutputs?: readonly Point[];
  required: readonly number[];
  tanks?: readonly StationTank[];
  /** Pictures for empty slots of a custom station. */
  hints?: Partial<Record<CellSlot, string>>;
  /** Block shown in the station picker. */
  block?: string;
};

const grid = [1, 19, 37].flatMap(y => [1, 19, 37].map(x => [[x, y]] as const));

export const stationLayouts: Record<RecipeStation, StationLayout & { output: Point }> = {
  // Any one cell will do, so none is required by itself.
  crafting: { art: "crafting", size: [116, 54], inputs: grid, output: [95, 19], required: [], block: "minecraft:crafting_table" },
  // Blast furnaces and smokers look the same, so they are shown as a furnace.
  furnace: { art: "furnace", size: [82, 54], inputs: [[[1, 1]], [[1, 37]]], output: [61, 19], required: [0], block: "minecraft:furnace" },
  smithing: { art: "smithing", size: [108, 58], inputs: [[[1, 41]], [[19, 41]], [[37, 41]]], output: [91, 41], required: [1, 2], block: "minecraft:smithing_table" },
  anvil: { art: "anvil", size: [134, 57], inputs: [[[10, 40]], [[59, 40]]], output: [117, 40], required: [0], block: "minecraft:anvil" },
  grindstone: { art: "grindstone", size: [116, 56], inputs: [[[19, 4]], [[19, 25]]], output: [99, 19], required: [0], block: "minecraft:grindstone" },
  brewing: { art: "brewing", size: [148, 60], inputs: [[[63, 2]], [[40, 36], [63, 43], [86, 36]], [[1, 2]]], output: [131, 22], required: [0, 1], block: "minecraft:brewing_stand" },
};

/** Which station a recipe is shown at. */
export type StationRef = Pick<Recipe, "station" | "stationId">;
export type Stations = readonly Station[] | undefined;

const at = ({ x, y }: { x: number; y: number }): Point => [x, y];
export function customLayout(station: Station): StationLayout {
  const [output, ...moreOutputs] = station.outputs.map(at);
  const hints = Object.fromEntries([...station.inputs.map((slot, i) => [i, slot.hint]), ...station.outputs.map((slot, i) => [i ? `output${i}` : "output", slot.hint])].filter(([, hint]) => hint));
  return { art: `custom_${station.id}`, custom: station, size: station.size, inputs: station.inputs.map(slot => [at(slot)]), output, moreOutputs,
    required: station.inputs.flatMap((slot, i) => slot.required ? i : []), block: station.icon,
    ...(station.tanks ? { tanks: station.tanks } : {}), ...(Object.keys(hints).length ? { hints } : {}) };
}
/** Validation reports a station that is gone; until it is fixed the recipe takes no room. */
const missingLayout: StationLayout = { art: "", size: [1, 1], inputs: [], required: [] };

export function layoutOf({ station, stationId }: StationRef, stations: Stations): StationLayout {
  if (station !== "custom") return stationLayouts[station];
  const custom = stations?.find(entry => entry.id === stationId);
  return custom ? customLayout(custom) : missingLayout;
}
export const sameStation = (a: StationRef, b: StationRef) => a.station === b.station && a.stationId === b.stationId;

export const recipeArt = (layout: StationLayout) => `textures/tzgq/recipe/${layout.art}`;

/** Where an item sits in a recipe: an input number, "output", or a further output of a custom station ("output1" is the second). */
export type CellSlot = number | "output" | `output${number}`;
export const isOutput = (slot: CellSlot) => typeof slot === "string";
const moreIndex = (slot: string) => Number(slot.slice("output".length)) - 1;
const moreSlot = (_: unknown, i: number): CellSlot => `output${i + 1}`;

/** Every slot of a station with its places, in reading order. */
export const layoutSlots = (layout: StationLayout): [CellSlot, readonly Point[]][] => [
  ...layout.inputs.map((places, i): [CellSlot, readonly Point[]] => [i, places]),
  ...(layout.output ? [["output", [layout.output]] as [CellSlot, readonly Point[]]] : []),
  ...(layout.moreOutputs ?? []).map((place, i): [CellSlot, readonly Point[]] => [moreSlot(place, i), [place]]),
];
const recipeSlots = (recipe: Recipe): CellSlot[] => [...recipe.inputs.keys(), "output", ...(recipe.moreOutputs ?? []).map(moreSlot)];

export const cellAt = (recipe: Recipe, slot: CellSlot) =>
  typeof slot === "number" ? recipe.inputs[slot] ?? null : slot === "output" ? recipe.output : recipe.moreOutputs?.[moreIndex(slot)] ?? null;

const withMore = ({ moreOutputs: _old, ...recipe }: Recipe, cells: (RecipeCell | null)[]): Recipe =>
  cells.some(Boolean) ? { ...recipe, moreOutputs: cells } : recipe;

export function withCell(recipe: Recipe, slot: CellSlot, cell: RecipeCell | null, stations?: Stations): Recipe {
  const { inputs, moreOutputs } = layoutOf(recipe, stations);
  if (slot === "output") return { ...recipe, output: cell };
  if (typeof slot === "string") return withMore(recipe, (moreOutputs ?? []).map((_, i) => i === moreIndex(slot) ? cell : recipe.moreOutputs?.[i] ?? null));
  return { ...recipe, inputs: inputs.map((_, i) => i === slot ? cell : recipe.inputs[i] ?? null) };
}

const withFluids = ({ fluids: _old, ...recipe }: Recipe, fluids: (RecipeFluid | null)[]): Recipe => fluids.some(Boolean) ? { ...recipe, fluids } : recipe;
export function withFluid(recipe: Recipe, index: number, fluid: RecipeFluid | null, stations?: Stations): Recipe {
  return withFluids(recipe, (layoutOf(recipe, stations).tanks ?? []).map((_, i) => i === index ? fluid : recipe.fluids?.[i] ?? null));
}
/** The liquids a recipe needs, or those it makes. */
export const recipeFluids = (recipe: Recipe, stations: Stations, output = false): RecipeFluid[] =>
  (layoutOf(recipe, stations).tanks ?? []).flatMap((tank, i) => !!tank.output === output ? recipe.fluids?.[i] ?? [] : []);

export function blankRecipe(id: string, station: StationRef | RecipeStation = "crafting", stations?: Stations): Recipe {
  const ref = typeof station === "string" ? { station } : station;
  return { id, station: ref.station, ...(ref.stationId ? { stationId: ref.stationId } : {}),
    inputs: withFuel(ref.station, layoutOf(ref, stations).inputs.map(() => null)), output: null };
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
export const withFuel = (station: Recipe["station"], inputs: Inputs): Inputs =>
  station === "furnace" && !inputs[1] ? [inputs[0] ?? null, { items: [{ itemId: "minecraft:coal" }] }] : inputs;

/** Changes the station and keeps what still has a place: cells stay put unless the 3×3 grid is involved. */
export function withStation(recipe: Recipe, target: StationRef | RecipeStation, stations?: Stations): Recipe {
  const { station, stationId } = typeof target === "string" ? { station: target } as StationRef : target;
  if (sameStation(recipe, { station, stationId })) return recipe;
  const layout = layoutOf({ station, stationId }, stations);
  const { shapeless: _shapeless, stationId: _stationId, ...rest } = recipe;
  const moved = withFluids(withMore({ ...rest, station, ...(stationId ? { stationId } : {}) }, (layout.moreOutputs ?? []).map((_, i) => recipe.moreOutputs?.[i] ?? null)), (layout.tanks ?? []).map((_, i) => recipe.fluids?.[i] ?? null));
  return withWays(moved, recipeWays(recipe).map(inputs => {
    const cells = recipe.station === "crafting" ? inputs.filter(Boolean) : inputs;
    return withFuel(station, Array.from({ length: layout.inputs.length }, (_, i) => cells[i] ?? null));
  }));
}

export const isBlank = (recipe: Recipe) => !recipeCells(recipe).length && !recipe.fluids?.some(Boolean);

export function recipeCells(recipe: Recipe): RecipeCell[] {
  return [...recipeWays(recipe).flat(), recipe.output, ...recipe.moreOutputs ?? []].filter(cell => cell !== null);
}

/** Everything in the recipes that has a text of its own. */
export const recipeTextKeys = (quest: Pick<Quest, "recipes">) =>
  (quest.recipes ?? []).flatMap(recipe => [recipe, ...recipeCells(recipe), ...(recipe.fluids ?? []).filter(fluid => fluid !== null)]).flatMap(entry => entry.textKey ?? []);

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
  if (typeof slot === "number" && ways.some(inputs => JSON.stringify(inputs[slot] ?? null) !== JSON.stringify(cell))) {
    return { kind: "item", slots: true, ids: ways.map((inputs, i) => {
      const items = inputs[slot]?.items ?? [];
      return items.length ? itemKey(items[i % items.length]) : "";
    }) };
  }
  const ids = cell ? cellItems(cell) : [];
  return ids.length > 1 ? { kind: "item", ids } : undefined;
}

export const recipeCarousels = (recipe: Recipe): SlotCarousel[] =>
  recipeSlots(recipe).flatMap(slot => slotCarousel(recipe, slot) ?? []);
export const questSlotCarousels = (quest: Pick<Quest, "recipes">) => (quest.recipes ?? []).flatMap(recipeCarousels);

/** Places a way still needs, in reading order. An empty grid needs its first cell. */
export function missingCells(recipe: Recipe, stations?: Stations): CellSlot[] {
  const layout = layoutOf(recipe, stations);
  const poured = recipeFluids(recipe, stations).length > 0;
  const dry = layout.tanks?.some((tank, i) => tank.required && !tank.output && !recipe.fluids?.[i]);
  const missing: CellSlot[] = [...new Set(recipeWays(recipe).flatMap(inputs => [
    ...layout.required.filter(i => !inputs[i]), ...(dry ? [0] : []),
    ...((recipe.station === "crafting" || recipe.station === "custom") && !poured && !inputs.some(Boolean) ? [0] : []),
  ]))];
  if (!recipe.output && !recipeFluids(recipe, stations, true).length) missing.push("output");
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
  if (!config.stations && !config.campaigns.some(campaign => campaign.quests.some(quest => quest.recipes)) &&
    !config.bounties?.some(board => board.pools.some(pool => pool.bounties.some(offer => offer.recipes)))) return config;
  const strip = <T extends { recipes?: unknown }>({ recipes: _recipes, ...rest }: T) => rest;
  const { stations: _stations, ...others } = config;
  return {
    ...others,
    campaigns: config.campaigns.map(campaign => ({ ...campaign, quests: campaign.quests.map(strip) })),
    ...(config.bounties ? { bounties: config.bounties.map(board => ({ ...board,
      pools: board.pools.map(pool => ({ ...pool, bounties: pool.bounties.map(strip) })) })) } : {}),
  } as QuestConfig;
}
