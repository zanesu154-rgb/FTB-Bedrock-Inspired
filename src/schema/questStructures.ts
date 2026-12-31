import { structureItems, type StructureRoom } from "../guide/structure";
import type { Condition, Quest, QuestConfig } from "./quest";
import type { QuestStructure } from "./structureShape";

/** Recipes and block pictures share the right column, and this many fit together. */
export const PICTURE_LIMIT = 4;
type Pictures = Pick<Quest, "recipes" | "structures" | "conditions">;
type Built = Extract<Condition, { type: "build_structure" }>;
/** The conditions whose structure is shown in the details, in their order. */
export const pictured = ({ conditions }: Pick<Quest, "conditions">) => conditions.filter((entry): entry is Built => entry.type === "build_structure" && !!entry.picture);
/** All block pictures of the details: first those of the quest, then those of its conditions (docs/spec/structure-condition.md). */
export const allStructures = (quest: Pick<Quest, "structures" | "conditions">): QuestStructure[] => [...quest.structures ?? [],
  ...pictured(quest).map(({ size, blockIds, cells, iconSize }) => ({ size, blockIds, cells, ...(iconSize ? { iconSize } : {}) }))];
export const pictureCount = (quest: Pictures) => (quest.recipes?.length ?? 0) + allStructures(quest).length;
export const hasPictures = (quest: Pictures) => pictureCount(quest) > 0;

/** With a title above and two lines below, a picture this high needs no scrolling. The page of the journal is longer. */
const ROOM = { dark: { width: 155, height: 62 }, journal: { width: 155, height: 90 } } as const;
export type PictureStyle = keyof typeof ROOM;
/** A size chosen by the author may be higher, because the column scrolls. */
export const structureRoom = ({ iconSize }: Pick<QuestStructure, "iconSize">, style: PictureStyle): StructureRoom =>
  ({ ...ROOM[style], ...(iconSize ? { height: Infinity } : {}) });

/** The blocks that the pictures of a quest show. Each takes one slot, in whichever picture it stands. */
export const shownBlocks = (quest: Pick<Quest, "structures" | "conditions">) => [...new Set(allStructures(quest).flatMap(part => structureItems(part).ids))];
export const usedBlocks = (quest: Pick<Quest, "structures" | "conditions">) => [...new Set(allStructures(quest).flatMap(part => part.blockIds))];

type Owner = Pick<Quest, "structures" | "conditions">;
type Owners = { campaigns: { quests: Owner[] }[]; bounties?: { pools: { bounties: Owner[] }[] }[] };
const owners = (config: Owners) => [...config.campaigns.flatMap(campaign => campaign.quests), ...(config.bounties ?? []).flatMap(board => board.pools.flatMap(pool => pool.bounties))];
/** Only one detail is open at a time, so all quests of a book share these slots. */
export const blockSlotCount = (config: Owners) => owners(config).reduce((most, quest) => Math.max(most, shownBlocks(quest).length), 0);
export const hasBlockPictures = (config: QuestConfig) => owners(config).some(quest => allStructures(quest).length > 0);

/** What it takes to build one, the most first. Hidden blocks count too. */
export function structureMaterials({ blockIds, cells }: Pick<QuestStructure, "blockIds" | "cells">) {
  return blockIds.map((id, i) => ({ id, count: cells.filter(cell => cell === i + 1).length })).filter(entry => entry.count).sort((a, b) => b.count - a.count);
}

export const structureTextKeys = ({ structures = [] }: Pick<Quest, "structures">) => structures.flatMap(({ titleKey, textKey }) => [titleKey, textKey].flatMap(key => key ?? []));
