import { fluidText, recipeTitle } from "../export/recipeText";
import { message } from "../i18n/messages";
import { projectLocale } from "../i18n/registry";
import type { LangPack } from "../schema/lang";
import { potionName } from "../schema/potions";
import { resolveProjectText } from "../schema/projectText";
import type { Recipe, RecipeCell } from "../schema/quest";
import { cellAt, layoutOf, layoutSlots, recipeFluids, slotCarousel, itemKey, itemOf, stationLayouts, type StationLayout, type Stations } from "../schema/recipe";
import { tankOverlay } from "../schema/station";
import { guideLines } from "./lines";
import { structureItems, structureView, type StructureView } from "./structure";
import { isBlock, type Guide, type GuideBlock } from "./schema";

/** Pictures may reach into the margins of a page. Texts keep to its 126. */
export const BLOCK_WIDTH = 142;
/** Free space above and below a block, and between its picture and the words below it. */
export const BLOCK_SPACE = { top: 3, words: 2, bottom: 4 } as const;

/** The brewing stand with a shorter arrow, because the one of quests is wider than a page. */
const narrowBrewing: StationLayout = { ...stationLayouts.brewing, art: "brewing_narrow", size: [142, 60], output: [125, 22] };
export const guideLayout = (recipe: Recipe, stations: Stations) => recipe.station === "brewing" ? narrowBrewing : layoutOf(recipe, stations);

/** Only large stations of the author's own are drawn smaller. */
export function blockSize(part: GuideBlock, stations: Stations) {
  if (part.kind === "image") return { width: part.width, height: part.height, scale: 1 };
  if (part.kind === "structure") {
    const { width, height } = structureView(part);
    return { width, height, scale: 1 };
  }
  const [width, height] = guideLayout(part.recipe, stations).size, scale = Math.min(1, BLOCK_WIDTH / width);
  return { width: width * scale, height: Math.ceil(height * scale), scale };
}

/** The words above and below a block, line by line. Materials are not listed: the items tell their names themselves. */
export function blockWords(part: GuideBlock, lang: LangPack, locale: string, stations: Stations) {
  const text = (key?: string) => key ? resolveProjectText(lang, locale, key).value.trim() : "";
  if (part.kind !== "recipe") return { title: [], caption: guideLines(text(part.textKey)) };
  const { recipe } = part, site = projectLocale(locale), custom = stations?.find(station => station.id === recipe.stationId);
  const name = (cell: RecipeCell) => text(cell.textKey) || cell.items[0].potion && potionOf(cell.items[0], locale) || "";
  const fluids = recipeFluids(recipe, stations).map(fluid => fluidText(fluid, site, text(fluid.textKey))).filter(Boolean);
  return { title: guideLines(recipeTitle(recipe, site, name, text(custom?.titleKey))), caption: guideLines(text(recipe.textKey) || fluids.join(message(site, "validation.separator"))) };
}
export const potionOf = ({ itemId, potion }: RecipeCell["items"][number], locale: string) =>
  potionName(itemId, potion!, locale, plain => message(projectLocale(locale), "ui.recipe.longPotion", { potion: plain })) ?? "";

export function blockHeight(part: GuideBlock, lang: LangPack, locale: string, stations: Stations) {
  const { title, caption } = blockWords(part, lang, locale, stations);
  return BLOCK_SPACE.top + title.length * 10 + blockSize(part, stations).height + (caption.length ? BLOCK_SPACE.words + caption.length * 10 : 0) + BLOCK_SPACE.bottom;
}

/** What is drawn for a block. Blocks that look the same share one control. Items and words come from slots. */
export type BlockLook = { caption: boolean; width: number; height: number; scale: number } & ({ kind: "image"; assetId: string } | { kind: "structure"; view: StructureView } | {
  kind: "recipe"; layout: StationLayout; fluids: (string | null)[]; front: boolean;
  /** Pictures for places that stay empty. */
  hints: { assetId: string; at: readonly [number, number] }[];
});
/** An item in a place of a recipe. Several take turns, and null is an empty turn. */
export type BlockItem = { id: string; count?: number; potion?: string; textKey?: string } | null;
export type PlacedBlock = { part: GuideBlock; side: 0 | 1; spot: number; look: number; /** What stands in the slots of the block, one after another. */ cells: BlockItem[][] };
/** One place for a block on the left or right page: the looks it can take, and its slots. */
export type BlockHolder = { side: 0 | 1; spot: number; looks: BlockLook[]; cells: number; first: number };

function lookOf(part: GuideBlock, stations: Stations, caption: boolean): BlockLook {
  const size = blockSize(part, stations);
  if (part.kind === "image") return { kind: "image", assetId: part.assetId, caption, ...size };
  if (part.kind === "structure") return { kind: "structure", view: structureItems(part).view, caption, ...size };
  const { recipe } = part, layout = guideLayout(recipe, stations);
  const fluids = (layout.tanks ?? []).map((_, i) => recipe.fluids?.[i]?.picture ?? null);
  return { kind: "recipe", layout, caption, fluids, front: fluids.some(Boolean) && !!layout.custom && tankOverlay(layout.custom).length > 0,
    hints: layoutSlots(layout).flatMap(([slot, places]) => {
      const hint = layout.hints?.[slot];
      return hint && !cellAt(recipe, slot) ? places.map(at => ({ assetId: hint, at })) : [];
    }), ...size };
}

function cellsOf(part: GuideBlock, stations: Stations): BlockItem[][] {
  // Every block takes one slot, however often it is drawn.
  if (part.kind === "structure") return structureItems(part).ids.map(id => [{ id }]);
  if (part.kind === "image") return [];
  const { recipe } = part;
  return layoutSlots(guideLayout(recipe, stations)).map(([slot]) => {
    const cell = cellAt(recipe, slot);
    const keys = slotCarousel(recipe, slot)?.ids ?? (cell ? [itemKey(cell.items[0])] : []);
    return keys.map((key): BlockItem => {
      if (!key) return null;
      const { itemId, potion } = itemOf(key);
      return { id: itemId, ...(cell?.count ? { count: cell.count } : {}), ...(potion ? { potion } : {}), ...(cell?.textKey ? { textKey: cell.textKey } : {}) };
    });
  });
}

/** Gives every block of the book its place in the window. `captioned` says whether there are words below it in any language. */
export function placeBlocks(guide: Guide, stations: Stations, captioned: (part: GuideBlock) => boolean, firstSlot: number) {
  const holders: BlockHolder[] = [], placed = new Map<GuideBlock, PlacedBlock>();
  for (const { pages } of guide.entries) for (const [page, { parts }] of pages.entries()) {
    const side = (page % 2) as 0 | 1;
    for (const [spot, part] of parts.filter(isBlock).entries()) {
      let holder = holders.find(entry => entry.side === side && entry.spot === spot);
      if (!holder) holders.push(holder = { side, spot, looks: [], cells: 0, first: 0 });
      const look = lookOf(part, stations, captioned(part)), key = JSON.stringify(look);
      let index = holder.looks.findIndex(entry => JSON.stringify(entry) === key);
      if (index < 0) index = holder.looks.push(look) - 1;
      const cells = cellsOf(part, stations);
      holder.cells = Math.max(holder.cells, cells.length);
      placed.set(part, { part, side, spot, look: index, cells });
    }
  }
  holders.sort((a, b) => a.side - b.side || a.spot - b.spot);
  let slot = firstSlot;
  for (const holder of holders) {
    holder.first = slot;
    // The title, the words below, then the items.
    slot += 2 + holder.cells;
  }
  return { holders, placed, end: slot };
}
