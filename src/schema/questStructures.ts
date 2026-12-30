import { structureItems, type StructureRoom } from "../guide/structure";
import type { Quest, QuestConfig } from "./quest";
import type { QuestStructure } from "./structureShape";

/** Recipes and block pictures share the right column, and this many fit together. */
export const PICTURE_LIMIT = 4;
type Pictures = Pick<Quest, "recipes" | "structures">;
export const pictureCount = ({ recipes, structures }: Pictures) => (recipes?.length ?? 0) + (structures?.length ?? 0);
export const hasPictures = (quest: Pictures) => pictureCount(quest) > 0;

/** With a title above and two lines below, a picture this high needs no scrolling. The page of the journal is longer. */
const ROOM = { dark: { width: 155, height: 62 }, journal: { width: 155, height: 90 } } as const;
export type PictureStyle = keyof typeof ROOM;
/** A size chosen by the author may be higher, because the column scrolls. */
export const structureRoom = ({ iconSize }: Pick<QuestStructure, "iconSize">, style: PictureStyle): StructureRoom =>
  ({ ...ROOM[style], ...(iconSize ? { height: Infinity } : {}) });

/** The blocks that the pictures of a quest show. Each takes one slot, in whichever picture it stands. */
export const shownBlocks = ({ structures = [] }: Pick<Quest, "structures">) => [...new Set(structures.flatMap(part => structureItems(part).ids))];
export const usedBlocks = ({ structures = [] }: Pick<Quest, "structures">) => [...new Set(structures.flatMap(part => part.blockIds))];

type Owners = { campaigns: { quests: Pick<Quest, "structures">[] }[]; bounties?: { pools: { bounties: Pick<Quest, "structures">[] }[] }[] };
const owners = (config: Owners) => [...config.campaigns.flatMap(campaign => campaign.quests), ...(config.bounties ?? []).flatMap(board => board.pools.flatMap(pool => pool.bounties))];
/** Only one detail is open at a time, so all quests of a book share these slots. */
export const blockSlotCount = (config: Owners) => owners(config).reduce((most, quest) => quest.structures ? Math.max(most, shownBlocks(quest).length) : most, 0);
export const hasBlockPictures = (config: QuestConfig) => owners(config).some(quest => quest.structures);

/** What it takes to build one, the most first. Hidden blocks count too. */
export function structureMaterials({ blockIds, cells }: QuestStructure) {
  return blockIds.map((id, i) => ({ id, count: cells.filter(cell => cell === i + 1).length })).filter(entry => entry.count).sort((a, b) => b.count - a.count);
}

export const structureTextKeys = ({ structures = [] }: Pick<Quest, "structures">) => structures.flatMap(({ titleKey, textKey }) => [titleKey, textKey].flatMap(key => key ?? []));
