import { z } from "zod";
import { isLangKey, isResourceId } from "./ids";

/** Block pictures stand in quests and in guides, so their shape has a file of its own. */
export const STRUCTURE_LIMITS = { size: 9, blocks: 24, icons: 1500, iconSizes: [6, 32] } as const;

const langKey = z.string().refine(isLangKey);
const edge = z.number().int().min(1).max(STRUCTURE_LIMITS.size);
/** `size`: along x, up, along z. `cells` is explained in src/guide/structure.ts. */
export const structureFields = {
  size: z.tuple([edge, edge, edge]), blockIds: z.array(z.string().refine(isResourceId)).max(STRUCTURE_LIMITS.blocks),
  cells: z.array(z.number().int().min(0).max(STRUCTURE_LIMITS.blocks)),
  /** Largest size of an icon. Without it a picture is as large as its place allows. */
  iconSize: z.number().int().min(STRUCTURE_LIMITS.iconSizes[0]).max(STRUCTURE_LIMITS.iconSizes[1]).optional(),
  /** The author's words under the picture. */
  textKey: langKey.optional(),
};
export type BlockGrid = { size: [number, number, number]; blockIds: string[]; cells: number[]; iconSize?: number };
/** Every place has a number, and every number a block. */
export const cellsFit = ({ size, blockIds, cells }: BlockGrid) => cells.length === size[0] * size[1] * size[2] && cells.every(cell => cell <= blockIds.length);
/** Which block of the list stands in the most places. */
export const mainBlock = ({ blockIds, cells }: Pick<BlockGrid, "blockIds" | "cells">): string | undefined => {
  const counts = blockIds.map((_, i) => cells.filter(cell => cell === i + 1).length);
  return blockIds[counts.indexOf(Math.max(...counts))];
};

/** A block picture in the details of a quest (docs/spec/quest-structures.md). */
export const questStructure = z.object({ ...structureFields, titleKey: langKey.optional() }).strict()
  .refine(cellsFit, { path: ["cells"], message: "cells" });
export type QuestStructure = z.infer<typeof questStructure>;
