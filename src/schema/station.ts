import { guideParts } from "../guide/schema";
import type { Bounty, Quest, QuestConfig, Recipe, RecipeCell, RecipeFluid, Station, StationPart, StationSlot, StationTank } from "./quest";

/** Machine pages of the author's own (docs/spec/custom-stations.md). */
export const STATION_LIMIT = 32;
export const STATION_INPUT_LIMIT = 12;
export const STATION_OUTPUT_LIMIT = 9;
export const STATION_TANK_LIMIT = 6;
export const STATION_PART_LIMIT = 24;
/** The column beside the description is 155 wide. */
export const STATION_SIZE = [155, 120] as const;

/** Pictures keep up to this many pixels per unit. */
export const STATION_DETAIL = 4;

/** Files in textures/tzgq/recipe/parts. */
export const stationArt = {
  slot: [18, 18], slot_large: [26, 26], arrow: [22, 15], plus: [13, 13], flame: [13, 13], energy: [14, 50], tank: [18, 50], water: [16, 48], lava: [16, 48],
} as const;
export type StationArt = keyof typeof stationArt;

export type Box = { x: number; y: number; width: number; height: number };
export type StationLayer = Box & { turn?: 1 | 2 | 3 } & ({ art: StationArt } | { assetId: string });

export function partBox(part: StationPart): Box {
  const { x, y } = part;
  if (part.kind === "image") return { x, y, width: part.width, height: part.height };
  const [width, height] = stationArt[part.kind];
  return part.kind === "arrow" && (part.turn ?? 0) % 2 ? { x, y, width: height, height: width } : { x, y, width, height };
}

/** The slot with its frame. */
export function slotBox({ x, y, frame }: StationSlot): Box {
  const edge = frame === "large" ? 5 : frame === "slot" ? 1 : 0;
  return { x: x - edge, y: y - edge, width: 16 + edge * 2, height: 16 + edge * 2 };
}

export const tankBox = ({ x, y, width, height, frame }: StationTank): Box => frame ? { x: x - 1, y: y - 1, width: width + 2, height: height + 2 } : { x, y, width, height };

/** Liquids the editor brings along. Any other picture is an uploaded one. */
export const builtinFluids = ["water", "lava"] as const;
export const isBuiltinFluid = (picture: string): picture is typeof builtinFluids[number] => (builtinFluids as readonly string[]).includes(picture);

type Content = Pick<Station, "parts" | "inputs" | "outputs" | "tanks">;
const layerOf = (part: StationPart): StationLayer => ({ ...partBox(part), ...("turn" in part && part.turn ? { turn: part.turn } : {}),
  ...(part.kind === "image" ? { assetId: part.assetId } : { art: part.kind }) });
const inFront = (part: StationPart) => part.kind === "image" && !!part.front;

/** Marks and borders of the tanks, which are painted once more over the liquid. */
export const tankOverlay = ({ parts, tanks = [] }: Pick<Station, "parts" | "tanks">): StationLayer[] =>
  parts.filter(part => inFront(part) && tanks.some(tank => overlap(partBox(part), tank))).map(layerOf);

/** What the page is painted from, bottom first. The editor and the exporter both use this list. */
export function stationLayers({ parts, inputs, outputs, tanks = [] }: Content): StationLayer[] {
  return [
    ...parts.filter(part => !inFront(part)).map(layerOf),
    ...tanks.flatMap((tank): StationLayer[] => tank.frame ? [{ ...tankBox(tank), art: "tank" }] : []),
    ...[...inputs, ...outputs].flatMap((slot): StationLayer[] => slot.frame === "none" ? []
      : [{ ...slotBox(slot), art: slot.frame === "large" ? "slot_large" : "slot" }]),
    ...parts.filter(inFront).map(layerOf),
  ];
}

export function contentBox({ parts, inputs, outputs, tanks = [] }: Content): Box {
  const boxes = [...parts.map(partBox), ...[...inputs, ...outputs].map(slotBox), ...tanks.map(tankBox)];
  if (!boxes.length) return { x: 0, y: 0, width: 1, height: 1 };
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x, height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}

const shift = <T extends { x: number; y: number }>(items: T[], dx: number, dy: number) => items.map(item => ({ ...item, x: item.x + dx, y: item.y + dy }));
export function moveStation<T extends Content>(station: T, dx: number, dy: number): T {
  return { ...station, parts: shift(station.parts, dx, dy), inputs: shift(station.inputs, dx, dy), outputs: shift(station.outputs, dx, dy), ...(station.tanks ? { tanks: shift(station.tanks, dx, dy) } : {}) };
}

/** Cuts the empty space around the page. */
export function trimStation<T extends Content>(station: T): T & Pick<Station, "size"> {
  const { x, y, width, height } = contentBox(station);
  return { ...moveStation(station, -x, -y), size: [width, height] };
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
export function slotsOverlap({ inputs, outputs, tanks = [] }: Pick<Station, "inputs" | "outputs" | "tanks">) {
  const icons: Box[] = [...[...inputs, ...outputs].map(({ x, y }) => ({ x, y, width: 16, height: 16 })), ...tanks];
  return icons.some((a, i) => icons.slice(i + 1).some(b => overlap(a, b)));
}

export const stationImages = ({ parts, inputs, outputs }: Content) =>
  [...parts.flatMap(part => part.kind === "image" ? part.assetId : []), ...[...inputs, ...outputs].flatMap(slot => slot.hint ?? [])];
/** Uploaded pictures of the liquids in recipes. */
export const recipeImages = ({ recipes }: WithRecipes) => (recipes ?? []).flatMap(recipe => (recipe.fluids ?? []).flatMap(fluid => fluid && !isBuiltinFluid(fluid.picture) ? fluid.picture : []));

/** Where each slot of an edited station was before. Undefined for a new slot. */
export type SlotMoves = { inputs: (number | undefined)[]; outputs: (number | undefined)[]; tanks?: (number | undefined)[] };

/** Items stay with their slot when the slots of a station change. */
export function moveCells(recipe: Recipe, stationId: string, { inputs, outputs, tanks = [] }: SlotMoves): Recipe {
  if (recipe.station !== "custom" || recipe.stationId !== stationId) return recipe;
  const place = <T>(cells: (T | null)[], from: (number | undefined)[]) => from.map(i => i === undefined ? null : cells[i] ?? null);
  const { moreOutputs, ways, fluids: old = [], ...rest } = recipe;
  const fluids: (RecipeFluid | null)[] = place(old, tanks);
  const [output = null, ...more]: (RecipeCell | null)[] = place([recipe.output, ...moreOutputs ?? []], outputs);
  return { ...rest, inputs: place(recipe.inputs, inputs), output,
    ...(more.some(Boolean) ? { moreOutputs: more } : {}), ...(fluids.some(Boolean) ? { fluids } : {}), ...(ways ? { ways: ways.map(way => place(way, inputs)) } : {}) };
}

type WithRecipes = Pick<Quest, "recipes">;
/** Changes the recipes of all quests, bounties and pages of a guide. */
export function mapRecipes(config: QuestConfig, change: (recipe: Recipe) => Recipe): QuestConfig {
  const edit = <T extends WithRecipes>(owner: T): T => {
    const recipes = owner.recipes?.map(change);
    return !recipes || recipes.every((recipe, i) => recipe === owner.recipes![i]) ? owner : { ...owner, recipes };
  };
  const { guide } = config;
  return {
    ...config, ...(guide ? { guide: { ...guide, entries: guide.entries.map(entry => ({ ...entry, pages: entry.pages.map(page => ({
      parts: page.parts.map(part => part.kind === "recipe" ? { ...part, recipe: change(part.recipe) } : part) })) })) } } : {}), campaigns: config.campaigns.map(campaign => ({ ...campaign, quests: campaign.quests.map(edit) })),
    ...(config.bounties ? { bounties: config.bounties.map(board => ({ ...board,
      pools: board.pools.map(pool => ({ ...pool, bounties: pool.bounties.map(edit) })) })) } : {}),
  };
}

type RecipeOwner = WithRecipes & Pick<Quest | Bounty, "id" | "titleKey">;
export const recipeOwners = (config: QuestConfig): RecipeOwner[] => [...config.campaigns.flatMap(campaign => campaign.quests),
  ...(config.bounties ?? []).flatMap(board => board.pools.flatMap(pool => pool.bounties)),
  ...(config.guide?.entries ?? []).map(({ id, titleKey, pages }) => ({ id, titleKey, recipes: pages.flatMap(page => page.parts.flatMap(part => part.kind === "recipe" ? part.recipe : [])) }))];

/** Pictures that stand on the pages of a guide. */
export const guideImages = (config: Pick<QuestConfig, "guide">) =>
  config.guide ? guideParts(config.guide).flatMap(part => part.kind === "image" ? part.assetId : []) : [];

/** The quests, bounties and guide entries that show recipes at a station. */
export function stationUsers(config: QuestConfig, stationId: string): RecipeOwner[] {
  return recipeOwners(config).filter(({ recipes }) => recipes?.some(recipe => recipe.station === "custom" && recipe.stationId === stationId));
}
