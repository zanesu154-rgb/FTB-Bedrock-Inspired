import { isLootTablePath, isResourceId, normalizeLootTable } from "../schema/quest";
import type { ImportedResources } from "./mainPack";
import { fields } from "./textureAtlas";

export type LootIndex = Record<string, { items: string[]; tables: string[] }>;

// Keep only literal drops and links, not the original files or dynamic functions.
export function lootReferences(data: Record<string, unknown>) {
  const items = new Set<string>(), tables = new Set<string>();
  for (const pool of Array.isArray(data.pools) ? data.pools : []) {
    const entries = fields(pool).entries;
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      const { name, type } = fields(entry);
      if (typeof name !== "string") continue;
      if (type === "item" && isResourceId(name)) items.add(name);
      if (type === "loot_table" && isLootTablePath(name)) tables.add(normalizeLootTable(name));
    }
  }
  return { items: [...items], tables: [...tables] };
}

// Rebuild after merging packs so overrides, removals and cross-pack links are respected.
export function linkLootTables(resources: ImportedResources, indexes: Iterable<LootIndex>) {
  const merged = new Map<string, LootIndex[string]>();
  for (const index of indexes) for (const [path, refs] of Object.entries(index)) merged.set(path, refs);
  const parents = new Map<string, Set<string>>();
  const drops = new Map<string, Set<string>>();
  for (const [path, refs] of merged) {
    for (const child of refs.tables) {
      if (!parents.has(child)) parents.set(child, new Set());
      parents.get(child)!.add(path);
    }
    for (const item of refs.items) {
      if (!resources[item]) continue;
      if (!drops.has(item)) drops.set(item, new Set());
      drops.get(item)!.add(path);
    }
  }
  for (const [item, paths] of drops) {
    // Set iteration visits newly added parents once, even in cyclic tables.
    for (const path of paths) for (const parent of parents.get(path) ?? []) paths.add(parent);
    resources[item] = { ...resources[item], lootTables: [...paths].sort() };
  }
  return resources;
}
