import type { BlockGrid } from "../schema/structureShape";

/** Blocks that fill the ground. A search for one of them finds hundreds of places. */
const COMMON = new Set(["stone", "deepslate", "dirt", "grass_block", "sand", "red_sand", "gravel", "sandstone", "granite", "diorite", "andesite", "tuff",
  "netherrack", "basalt", "blackstone", "soul_sand", "soul_soil", "end_stone"].map(id => "minecraft:" + id));
const LIT = new Set(["furnace", "blast_furnace", "smoker", "redstone_lamp", "redstone_ore", "deepslate_redstone_ore"]);

/** All names that a block can have in the world. It is the opposite of `itemOf` in src/guide/mcstructure.ts. */
export function worldIds(id: string): string[] {
  if (!id.startsWith("minecraft:")) return [id];
  const name = id.slice(10);
  const other = LIT.has(name) ? "lit_" + name
    : name.endsWith("cut_copper_slab") ? name.replace("cut_copper_slab", "double_cut_copper_slab")
    : name.endsWith("_slab") ? name.replace(/_slab$/, "_double_slab")
    : name === "dirt" ? "farmland" : name === "daylight_detector" ? "daylight_detector_inverted" : undefined;
  return other ? [id, "minecraft:" + other] : [id];
}

const countsOf = ({ blockIds, cells }: BlockGrid) => blockIds.map((_, i) => cells.filter(cell => cell === i + 1).length);
export const onlyCommon = ({ blockIds }: BlockGrid) => blockIds.length > 0 && blockIds.every(id => COMMON.has(id));

/** What the game needs to find a structure. The search starts with block number `first`, the one that is the least likely to stand elsewhere. */
export function worldStructure(part: BlockGrid) {
  const counts = countsOf(part), weight = (i: number) => counts[i] + (COMMON.has(part.blockIds[i]) ? part.cells.length : 0);
  const first = counts.reduce((best, count, i) => count && (best < 0 || weight(i) < weight(best)) ? i : best, -1) + 1;
  return { size: [...part.size], blocks: part.blockIds.map(worldIds), cells: [...part.cells], first };
}
