import type { Bounty, Quest, QuestConfig, Recipe, RecipeCell, Station, StationPart, StationSlot } from "./quest";

/** Machine pages of the author's own (docs/spec/custom-stations.md). */
export const STATION_LIMIT = 32;
export const STATION_INPUT_LIMIT = 12;
export const STATION_OUTPUT_LIMIT = 9;
export const STATION_PART_LIMIT = 24;
/** The column beside the description is 155 wide. */
export const STATION_SIZE = [155, 120] as const;

/** Pictures keep up to this many pixels per unit. */
export const STATION_DETAIL = 4;

/** Files in textures/tzgq/recipe/parts. */
export const stationArt = {
  slot: [18, 18], slot_large: [26, 26], arrow: [22, 15], plus: [13, 13], flame: [13, 13], energy: [14, 50],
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

/** What the page is painted from, bottom first. The editor and the exporter both use this list. */
export function stationLayers({ parts, inputs, outputs }: Pick<Station, "parts" | "inputs" | "outputs">): StationLayer[] {
  const layer = (part: StationPart): StationLayer => ({ ...partBox(part), ...("turn" in part && part.turn ? { turn: part.turn } : {}),
    ...(part.kind === "image" ? { assetId: part.assetId } : { art: part.kind }) });
  const over = (part: StationPart) => part.kind === "image" && !!part.front;
  return [
    ...parts.filter(part => !over(part)).map(layer),
    ...[...inputs, ...outputs].flatMap((slot): StationLayer[] => slot.frame === "none" ? []
      : [{ ...slotBox(slot), art: slot.frame === "large" ? "slot_large" : "slot" }]),
    ...parts.filter(over).map(layer),
  ];
}

export function contentBox({ parts, inputs, outputs }: Pick<Station, "parts" | "inputs" | "outputs">): Box {
  const boxes = [...parts.map(partBox), ...[...inputs, ...outputs].map(slotBox)];
  if (!boxes.length) return { x: 0, y: 0, width: 1, height: 1 };
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x, height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}

const shift = <T extends { x: number; y: number }>(items: T[], dx: number, dy: number) => items.map(item => ({ ...item, x: item.x + dx, y: item.y + dy }));
export function moveStation<T extends Pick<Station, "parts" | "inputs" | "outputs">>(station: T, dx: number, dy: number): T {
  return { ...station, parts: shift(station.parts, dx, dy), inputs: shift(station.inputs, dx, dy), outputs: shift(station.outputs, dx, dy) };
}

/** Cuts the empty space around the page. */
export function trimStation<T extends Pick<Station, "parts" | "inputs" | "outputs">>(station: T): T & Pick<Station, "size"> {
  const { x, y, width, height } = contentBox(station);
  return { ...moveStation(station, -x, -y), size: [width, height] };
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
export function slotsOverlap({ inputs, outputs }: Pick<Station, "inputs" | "outputs">) {
  const icons = [...inputs, ...outputs].map(({ x, y }) => ({ x, y, width: 16, height: 16 }));
  return icons.some((a, i) => icons.slice(i + 1).some(b => overlap(a, b)));
}

export const stationImages = (station: Pick<Station, "parts">) => station.parts.flatMap(part => part.kind === "image" ? part.assetId : []);

/** Where each slot of an edited station was before. Undefined for a new slot. */
export type SlotMoves = { inputs: (number | undefined)[]; outputs: (number | undefined)[] };

/** Items stay with their slot when the slots of a station change. */
export function moveCells(recipe: Recipe, stationId: string, { inputs, outputs }: SlotMoves): Recipe {
  if (recipe.station !== "custom" || recipe.stationId !== stationId) return recipe;
  const place = (cells: (RecipeCell | null)[], from: (number | undefined)[]) => from.map(i => i === undefined ? null : cells[i] ?? null);
  const { moreOutputs, ways, ...rest } = recipe;
  const [output = null, ...more] = place([recipe.output, ...moreOutputs ?? []], outputs);
  return { ...rest, inputs: place(recipe.inputs, inputs), output,
    ...(more.some(Boolean) ? { moreOutputs: more } : {}), ...(ways ? { ways: ways.map(way => place(way, inputs)) } : {}) };
}

type WithRecipes = Pick<Quest, "recipes">;
/** Changes the recipes of all quests and bounties. */
export function mapRecipes(config: QuestConfig, change: (recipe: Recipe) => Recipe): QuestConfig {
  const edit = <T extends WithRecipes>(owner: T): T => {
    const recipes = owner.recipes?.map(change);
    return !recipes || recipes.every((recipe, i) => recipe === owner.recipes![i]) ? owner : { ...owner, recipes };
  };
  return {
    ...config, campaigns: config.campaigns.map(campaign => ({ ...campaign, quests: campaign.quests.map(edit) })),
    ...(config.bounties ? { bounties: config.bounties.map(board => ({ ...board,
      pools: board.pools.map(pool => ({ ...pool, bounties: pool.bounties.map(edit) })) })) } : {}),
  };
}

/** The quests and bounties that show recipes at a station. */
export function stationUsers(config: QuestConfig, stationId: string): (Quest | Bounty)[] {
  const uses = ({ recipes }: WithRecipes) => !!recipes?.some(recipe => recipe.station === "custom" && recipe.stationId === stationId);
  return [...config.campaigns.flatMap(campaign => campaign.quests.filter(uses)),
    ...(config.bounties ?? []).flatMap(board => board.pools.flatMap(pool => pool.bounties.filter(uses)))];
}
