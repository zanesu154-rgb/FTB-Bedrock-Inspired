import blocks from "./blocks.json";
import { STRUCTURE_LIMITS, type BlockGrid } from "../schema/structureShape";
import type { GuidePart } from "./schema";

/**
 * Block pictures: item icons of the game laid over each other. x goes to the lower right, z to the lower left and y up.
 * `cells` holds one number for each place, first along x, then z, then y: 0 is empty, 1 the first of `blockIds`.
 */
export type Structure = Extract<GuidePart, { kind: "structure" }>;
export type StructureSize = BlockGrid["size"];
export type StructureRoom = { width: number; height: number };

const solid = new Set(blocks.solid), shaped = new Set(blocks.shaped);
/** Blocks whose icon is flat cannot stand in a picture. Those of add-ons are not known, so the author decides. */
export const canStand = (id: string) => !id.startsWith("minecraft:") || solid.has(id.slice(10)) || shaped.has(id.slice(10));
/** In the world these join their neighbours. Their icon is always a short piece. */
export const joins = (id: string) => /^minecraft:.*(_fence|_wall)$/.test(id);
const hides = (id: string | undefined) => !!id && id.startsWith("minecraft:") && solid.has(id.slice(10));

/** Steps between two blocks for an icon of size 1, measured in the game. */
const STEP = { side: 0.442, down: 0.221, up: 0.541 };
/** The icon is a little larger than the step, or hairlines would show between the blocks. */
const OVERLAP = 1.015;
/** The first page of an entry has room for this below the name, with one line of words. */
export const STRUCTURE_ROOM = { width: 142, height: 111 };

export const cellOf = ([width, , depth]: StructureSize, x: number, y: number, z: number) => x + (z + y * depth) * width;
const placesOf = ([width, height, depth]: StructureSize) => Array.from({ length: width * height * depth }, (_, i) =>
  ({ i, x: i % width, z: Math.floor(i / width) % depth, y: Math.floor(i / width / depth) }));

export type StructureView = { size: number; width: number; height: number; cells: { block: number; x: number; y: number;
  /** Counted from the back, where the icons need layers. */ depth?: number }[] };
/**
 * Where every icon stands, from back to front, and how large it is. Empty space around the blocks is left out,
 * and so is a block behind three whole ones. Without blocks it has the size of the empty space.
 */
export function structureView({ size, blockIds, cells, iconSize = STRUCTURE_LIMITS.iconSizes[1] }: BlockGrid, room: StructureRoom = STRUCTURE_ROOM): StructureView {
  const id = (x: number, y: number, z: number) => x < size[0] && y < size[1] && z < size[2] ? blockIds[cells[cellOf(size, x, y, z)] - 1] : undefined;
  const all = placesOf(size), filled = all.filter(({ i }) => cells[i]), around = filled.length ? filled : all;
  const range = (value: (place: typeof all[number]) => number): [number, number] => [Math.min(...around.map(value)), Math.max(...around.map(value))];
  const across = ({ x, z }: { x: number; z: number }) => (x - z) * STEP.side, down = ({ x, y, z }: { x: number; y: number; z: number }) => (x + z) * STEP.down - y * STEP.up;
  // Half a block on every side: as wide as two steps, as high as two steps down and one up.
  const halfWide = STEP.side, halfHigh = STEP.down + STEP.up / 2;
  const [left, right] = range(across), [top, bottom] = range(down);
  const wide = right - left + halfWide * 2, high = bottom - top + halfHigh * 2;
  const icon = Math.max(1, Math.floor(Math.min(iconSize, room.width / wide, room.height / high)));
  const exact = (value: number) => Math.round(value * 100) / 100;
  const seen = filled.filter(({ x, y, z }) => !(hides(id(x + 1, y, z)) && hides(id(x, y + 1, z)) && hides(id(x, y, z + 1))));
  // The game draws flat icons after all solid ones of the same layer. Only blocks of add-ons can be flat, or missing.
  const layered = blockIds.some(id => !id.startsWith("minecraft:")), back = Math.min(...seen.map(({ x, y, z }) => x + y + z));
  return { size: exact(icon * OVERLAP), width: exact(wide * icon), height: Math.ceil(high * icon),
    cells: seen.sort((a, b) => a.x + a.y + a.z - b.x - b.y - b.z).map(place => ({ block: cells[place.i] - 1,
      x: exact((across(place) - left + halfWide) * icon - icon * OVERLAP / 2), y: exact((down(place) - top + halfHigh) * icon - icon * OVERLAP / 2), ...(layered ? { depth: place.x + place.y + place.z - back } : {}) })) };
}

/** The size of its icons in whole pixels. */
export const structureIcon = (part: BlockGrid, room?: StructureRoom) => Math.round(structureView(part, room).size / OVERLAP);

/** The blocks that are seen, each once, and the icons with the place of their block in that list. */
export function structureItems(part: BlockGrid, room?: StructureRoom) {
  const view = structureView(part, room), used = [...new Set(view.cells.map(cell => cell.block))].sort((a, b) => a - b);
  return { ids: used.map(block => part.blockIds[block]), view: { ...view, cells: view.cells.map(cell => ({ ...cell, block: used.indexOf(cell.block) })) } };
}

export const newStructure = (): Structure => ({ kind: "structure", size: [3, 3, 3], blockIds: [], cells: Array(27).fill(0) });

/** Another size or order of places. `from` says where the block of a place was, or nothing for an empty one. */
function rebuilt<T extends BlockGrid>(part: T, size: StructureSize, from: (x: number, y: number, z: number) => [number, number, number] | undefined): T {
  return { ...part, size, cells: placesOf(size).map(({ x, y, z }) => {
    const old = from(x, y, z);
    return old && old.every((value, axis) => value >= 0 && value < part.size[axis]) ? part.cells[cellOf(part.size, ...old)] : 0;
  }) };
}
export const resized = <T extends BlockGrid>(part: T, width: number, depth: number) => tidy(rebuilt(part, [width, part.size[1], depth], (x, y, z) => [x, y, z]));
/** A new layer above `after`, empty or like it. */
export const withLayer = <T extends BlockGrid>(part: T, after: number, copy: boolean) =>
  part.size[1] >= STRUCTURE_LIMITS.size ? part : rebuilt(part, [part.size[0], part.size[1] + 1, part.size[2]], (x, y, z) => y === after + 1 ? copy ? [x, after, z] : undefined : [x, y > after ? y - 1 : y, z]);
export const withoutLayer = <T extends BlockGrid>(part: T, layer: number) =>
  part.size[1] < 2 ? part : tidy(rebuilt(part, [part.size[0], part.size[1] - 1, part.size[2]], (x, y, z) => [x, y >= layer ? y + 1 : y, z]));
/** A quarter turn clockwise, seen from above. The blocks themselves keep the side they show. */
export const turned = <T extends BlockGrid>(part: T) => rebuilt(part, [part.size[2], part.size[1], part.size[0]], (x, y, z) => [z, y, part.size[2] - 1 - x]);

/** Puts a block, or nothing, in some places. */
export function painted<T extends BlockGrid>(part: T, places: Iterable<number>, id?: string): T {
  const blockIds = !id || part.blockIds.includes(id) ? part.blockIds : [...part.blockIds, id];
  const cells = [...part.cells], value = id ? blockIds.indexOf(id) + 1 : 0;
  for (const place of places) cells[place] = value;
  return tidy({ ...part, blockIds, cells });
}
/** Another block in all places of one. */
export function replaced<T extends BlockGrid>(part: T, from: string, to: string): T {
  const blockIds = part.blockIds.map(id => id === from ? to : id), first = blockIds.map(id => blockIds.indexOf(id) + 1);
  return tidy({ ...part, blockIds, cells: part.cells.map(cell => cell && first[cell - 1]) });
}
/** Forgets the blocks that stand nowhere. */
function tidy<T extends BlockGrid>(part: T): T {
  const used = part.blockIds.map((_, i) => part.cells.includes(i + 1)), order = part.blockIds.map((_, i) => used.slice(0, i).filter(Boolean).length + 1);
  return used.every(Boolean) ? part : { ...part, blockIds: part.blockIds.filter((_, i) => used[i]), cells: part.cells.map(cell => cell && order[cell - 1]) };
}
