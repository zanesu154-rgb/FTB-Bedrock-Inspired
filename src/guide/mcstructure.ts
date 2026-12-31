import { strFromU8, Unzlib } from "fflate";
import { GUIDE_LIMITS } from "./schema";
import { canStand, cellOf, painted, turned, type Structure, type StructureSize } from "./structure";

/** Reads the files that a structure block exports. Written from the public description of the format. */
type Tag = number | bigint | string | Uint8Array | Tag[] | { [name: string]: Tag };
type Compound = { [name: string]: Tag };

const DEPTH = 64;
/** Little-endian NBT. */
function readNbt(data: Uint8Array): Tag {
  const view = new DataView(data.buffer, data.byteOffset, data.length);
  let at = 0;
  const skip = (length: number) => {
    if (length < 0 || at + length > data.length) throw Error("structure.damaged");
    at += length;
    return at - length;
  };
  const int = () => view.getInt32(skip(4), true);
  const text = () => {
    const length = view.getUint16(skip(2), true), from = skip(length);
    return strFromU8(data.subarray(from, from + length));
  };
  const list = (read: () => Tag, smallest: number) => {
    const length = Math.max(0, int());
    if (length * smallest > data.length - at) throw Error("structure.damaged");
    return Array.from({ length }, read);
  };
  const value = (kind: number, depth: number): Tag => {
    if (depth > DEPTH) throw Error("structure.damaged");
    switch (kind) {
      case 1: return view.getInt8(skip(1));
      case 2: return view.getInt16(skip(2), true);
      case 3: return int();
      case 4: return view.getBigInt64(skip(8), true);
      case 5: return view.getFloat32(skip(4), true);
      case 6: return view.getFloat64(skip(8), true);
      case 7: {
        const length = int(), from = skip(length);
        return data.subarray(from, from + length);
      }
      case 8: return text();
      case 9: {
        const kind = data[skip(1)];
        // The end tag has no value, so nothing would limit the length of such a list.
        return kind ? list(() => value(kind, depth + 1), 1) : (skip(4), []);
      }
      case 10: {
        const result: Compound = {};
        for (let kind = data[skip(1)]; kind; kind = data[skip(1)]) {
          const name = text();
          Object.defineProperty(result, name, { value: value(kind, depth + 1), enumerable: true, configurable: true });
        }
        return result;
      }
      case 11: return list(int, 4);
      case 12: return list(() => view.getBigInt64(skip(8), true), 8);
      default: throw Error("structure.damaged");
    }
  };
  if (data[skip(1)] !== 10) throw Error("structure.damaged");
  text();
  return value(10, 0);
}

/** Far more than the largest building that a structure block can save. */
const UNPACKED_LIMIT = 64 * 1024 * 1024;
function unpack(data: Uint8Array) {
  const parts: Uint8Array[] = [];
  let length = 0, whole = false;
  const stream = new Unzlib((part, last) => {
    length += part.length;
    if (length > UNPACKED_LIMIT) throw Error("structure.damaged");
    parts.push(part);
    whole = last;
  });
  // In pieces, so that a small file cannot unpack to any size before it is noticed.
  for (let at = 0; at < data.length; at += 65536) stream.push(data.subarray(at, at + 65536), at + 65536 >= data.length);
  if (!whole) throw Error("structure.damaged");
  const all = new Uint8Array(length);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

const inside = (tag: Tag | undefined, name: string) => tag && typeof tag === "object" && !Array.isArray(tag) && !(tag instanceof Uint8Array) && Object.hasOwn(tag, name) ? tag[name] : undefined;
const listOf = (tag: Tag | undefined) => Array.isArray(tag) ? tag : undefined;

/** Blocks that are no item under their own name. */
const plain: Record<string, string> = { farmland: "dirt", daylight_detector_inverted: "daylight_detector", sticky_piston_arm_collision: "", piston_arm_collision: "" };
export function itemOf(name: string) {
  if (!name.startsWith("minecraft:")) return name;
  const own = name.slice(10);
  return "minecraft:" + (plain[own] ?? (own === "lit_pumpkin" ? own : own.replace(/^lit_/, "").replace(/_double_slab$/, "_slab").replace(/(^|_)double_cut_copper/, "$1cut_copper")));
}

const AIR = new Set(["minecraft:air", "minecraft:structure_void", "minecraft:light_block"]);
const COMPASS = ["north", "east", "south", "west"];
type States = Tag | undefined;
/** Where a block looks, as a quarter turn from north, and where its icon looks: to the lower right, and stairs rise to the upper left. */
function facing(id: string, states: States): { now: number; icon: number; /** The opposite way looks the same. */ both?: boolean } | undefined {
  const cardinal = inside(states, "minecraft:cardinal_direction"), number = inside(states, "facing_direction"), named = inside(states, "minecraft:facing_direction"), stairs = inside(states, "weirdo_direction");
  if (id.endsWith("_stairs")) return typeof stairs === "number" ? { now: [1, 3, 2, 0][stairs], icon: 3 } : undefined;
  const now = typeof cardinal === "string" ? COMPASS.indexOf(cardinal) : typeof named === "string" ? COMPASS.indexOf(named) : typeof number === "number" ? [-1, -1, 0, 2, 3, 1][number] ?? -1 : -1;
  // The icon of a gate runs to the lower right, so it is passed from the lower left.
  if (id.endsWith("fence_gate")) return now >= 0 ? { now, icon: 0, both: true } : undefined;
  return now >= 0 ? { now, icon: 1 } : undefined;
}
const fitsIcon = ({ now, icon, both }: { now: number; icon: number; both?: boolean }, turns: number) => (now + turns - icon + 4) % (both ? 2 : 4) === 0;
/** Lies, hangs or fills its place in a way that the icon does not show. */
const laidOtherwise = (name: string, states: States) => ["x", "z"].includes(String(inside(states, "pillar_axis"))) || inside(states, "minecraft:vertical_half") === "top" ||
  inside(states, "upside_down_bit") === 1 || inside(states, "top_slot_bit") === 1 || /_double_(slab|cut_copper)/.test(name);

export type ImportedStructure = { part: Structure; /** Blocks without a solid icon, which are left out. */ missing: string[]; /** Blocks that look another way in the picture. */ otherwise: string[] };
export type StructureProblem = { code: "damaged" | "empty" | "size" | "kinds"; size?: StructureSize; count?: number };

/** The blocks of a file without the air around them, turned so that most of them look the way their icon does. */
export function readStructure(data: Uint8Array): ImportedStructure | StructureProblem {
  let root: Tag, body: Tag | undefined;
  try {
    root = readNbt(data);
    body = inside(root, "structure");
    // Since 26.60 the game packs the blocks into a zlib-compressed file of their own.
    if (body instanceof Uint8Array) body = readNbt(inside(root, "compression") === 1 ? unpack(body) : body);
  } catch { return { code: "damaged" }; }
  const [width, height, depth] = (listOf(inside(root, "size")) ?? []).map(Number);
  const indices = listOf(listOf(inside(body, "block_indices"))?.[0]), palette = listOf(inside(inside(inside(body, "palette"), "default"), "block_palette"));
  // A file that only holds an entity.
  if (indices && !indices.length) return { code: "empty" };
  if (!indices || !palette || !(width > 0 && height > 0 && depth > 0) || indices.length !== width * height * depth) return { code: "damaged" };

  const kinds = palette.map(entry => {
    const name = String(inside(entry, "name") ?? ""), states = inside(entry, "states"), id = itemOf(name.includes(":") ? name : "minecraft:" + name);
    return { name, id, states, air: !name || AIR.has(name), stands: canStand(id) };
  });
  const missing = new Set<string>(), blocks: { x: number; y: number; z: number; kind: number }[] = [];
  indices.forEach((index, i) => {
    const kind = kinds[Number(index)];
    if (!kind || kind.air) return;
    // The file counts along z first, then y, then x.
    if (kind.stands) blocks.push({ x: Math.floor(i / depth / height), y: Math.floor(i / depth) % height, z: i % depth, kind: Number(index) });
    else missing.add(kind.name);
  });
  if (!blocks.length) return { code: "empty" };
  const range = (axis: "x" | "y" | "z") => blocks.reduce(([least, most], block) => [Math.min(least, block[axis]), Math.max(most, block[axis])], [Infinity, -Infinity]);
  const [[left, right], [low, high], [back, front]] = [range("x"), range("y"), range("z")];
  const size: StructureSize = [right - left + 1, high - low + 1, front - back + 1];
  if (size.some(edge => edge > GUIDE_LIMITS.structureSize)) return { code: "size", size };
  const ids = new Set(blocks.map(block => kinds[block.kind].id));
  if (ids.size > GUIDE_LIMITS.structureBlocks) return { code: "kinds", count: ids.size };

  let part: Structure = { kind: "structure", size, blockIds: [], cells: Array(size[0] * size[1] * size[2]).fill(0) };
  for (const id of ids) part = painted(part, blocks.filter(block => kinds[block.kind].id === id).map(({ x, y, z }) => cellOf(size, x - left, y - low, z - back)), id);

  const looks = kinds.map(({ id, states }) => facing(id, states));
  const fits = (turns: number) => blocks.filter(({ kind }) => { const look = looks[kind]; return look && fitsIcon(look, turns); }).length;
  const turns = [0, 1, 2, 3].reduce((best, next) => fits(next) > fits(best) ? next : best);
  for (let i = 0; i < turns; i++) part = turned(part);
  const otherwise = new Set(blocks.flatMap(({ kind }) => {
    const { id, name, states } = kinds[kind], look = looks[kind];
    return laidOtherwise(name, states) || look && !fitsIcon(look, turns) ? [id] : [];
  }));
  return { part, missing: [...missing], otherwise: [...otherwise] };
}
