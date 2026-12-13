import { fallback } from "./registry";
import type { OfficialCatalog } from "../editor/officialCatalog";

export type NameShard = {
  locale: string;
  source: "official" | "community";
  origin: string;
  sha256: string;
  names: Record<string, string>;
  missing: string[];
};

export function indexNames(catalog: OfficialCatalog, strings: Record<string,string>, metadata: Omit<NameShard, "names" | "missing">): NameShard {
  const names: Record<string,string> = {};
  const missing: string[] = [];
  for (const [kind, rows] of [["item", catalog.items], ["entity", catalog.entities]] as const) {
    for (const [id, entry] of Object.entries(rows)) {
      const key = kind + "/" + id;
      const value = entry.key && strings[entry.key];
      if (value?.trim() && !/%\d*\$?[a-z]/i.test(value)) names[key] = value;
      else missing.push(key);
    }
  }
  return { ...metadata, names, missing };
}

export function resolveName(shards: Record<string,NameShard>, locale: string, key: string) {
  for (const id of fallback(locale)) {
    const shard = shards[id];
    const name = shard?.names[key];
    if (name) return { name, locale: id, source: shard.source, fallback: id !== locale };
  }
  return { name: key.slice(key.indexOf("/") + 1), source: "id", fallback: true };
}
