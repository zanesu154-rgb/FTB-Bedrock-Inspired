import { isResourceId } from "../schema/quest";
import { fields } from "./textureAtlas";
import type { ItemNames, PackReference } from "./mainPack";

export type BiomeRule = { all: BiomeRule[] } | { any: BiomeRule[] } |
  { value: string; tag: boolean; exclude: boolean };
export type Placement = {
  salt: number; spacing: number; separation: number; spread_type: "linear" | "triangular";
  dimensionId: string; filter?: BiomeRule;
};
export type Structure = { id: string; names: ItemNames[string]; placement: Placement; packs: PackReference[] };
export type Structures = Record<string, Structure>;

function rule(input: unknown): BiomeRule | undefined {
  const row = fields(input);
  const children = Array.isArray(input) ? input : row.any_of ?? row.all_of ?? row.none_of;
  if (Array.isArray(children)) {
    const parts = children.map(rule).filter((r): r is BiomeRule => !!r);
    if (!parts.length) return;
    if (row.none_of) return { all: parts.map(negate) };
    return row.any_of || Array.isArray(input) ? { any: parts } : { all: parts };
  }
  const tag = row.test === "has_biome_tag";
  const value = typeof input === "string" ? input : row.value;
  if (typeof value !== "string" || !value || (!tag && typeof input !== "string" &&
    row.test !== "is_biome" && row.test !== "biome")) return;
  return { value: tag || value.includes(":") ? value : "minecraft:" + value, tag,
    exclude: ["!=", "not", "not_equals", "<>"].includes(String(row.operator)) };
}

function negate(rule: BiomeRule): BiomeRule {
  if ("all" in rule) return { any: rule.all.map(negate) };
  if ("any" in rule) return { all: rule.any.map(negate) };
  return { ...rule, exclude: !rule.exclude };
}

function inferDimension(filter?: BiomeRule): string | undefined {
  if (!filter) return;
  if ("value" in filter) {
    if (filter.exclude) return;
    const id = filter.value.replace(/^minecraft:/, "");
    if (["nether", "hell", "nether_wastes", "basalt_deltas", "soulsand_valley", "soul_sand_valley", "crimson_forest", "warped_forest"].includes(id)) return "minecraft:nether";
    if (id === "the_end" || id === "end") return "minecraft:the_end";
    return;
  }
  const dims = ("all" in filter ? filter.all : filter.any).map(inferDimension);
  return "all" in filter ? dims.find(Boolean) : dims.every(id => id === dims[0]) ? dims[0] : undefined;
}

export function parseStructures(files: Record<string, unknown>[], pack: PackReference,
  names: (id: string) => ItemNames[string]): Structures {
  const definitions = new Map<string, Record<string, unknown>>();
  for (const file of files) {
    const def = fields(file["minecraft:jigsaw"] ?? file["minecraft:structure"]);
    const id = fields(def.description).identifier;
    if (typeof id === "string") definitions.set(id, def);
  }
  const result: Structures = {};
  for (const file of files) {
    const set = fields(file["minecraft:structure_set"]);
    const p = fields(set.placement);
    const { salt, spacing, separation, spread_type = "linear" } = p;
    if (p.type !== "minecraft:random_spread" || !Array.isArray(set.structures) ||
      typeof salt !== "number" || typeof spacing !== "number" || typeof separation !== "number" ||
      ![salt, spacing, separation].every(Number.isSafeInteger) || separation < 0 || spacing <= separation || spacing > 2147483647 ||
      (spread_type !== "linear" && spread_type !== "triangular")) continue;
    for (const member of set.structures) {
      const id = typeof member === "string" ? member : fields(member).structure;
      if (typeof id !== "string" || !isResourceId(id) || id.startsWith("minecraft:")) continue;
      const def = definitions.get(id) ?? {};
      const filter = rule(def.biome_filters ?? def.biomes);
      const dim = set.dimension ?? fields(set.description).dimension ?? p.dimension ?? def.dimension ?? fields(def.description).dimension;
      const dimensionId = typeof dim === "string" ? (dim.includes(":") ? dim : "minecraft:" + dim) : inferDimension(filter) ?? "minecraft:overworld";
      if (!isResourceId(dimensionId)) continue;
      result[id] = { id, names: names(id), packs: [pack], placement: { salt, spacing, separation, spread_type, dimensionId, filter } };
    }
  }
  return result;
}
