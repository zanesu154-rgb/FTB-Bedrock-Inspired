import catalog from "./officialCatalog.generated.json";
import paths from "./officialLootTables.generated.json";

import { dictionaries, message, resolveMessage } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";

/** Vanilla loot tables (behavior_pack/loot_tables, block drops left out), from scripts/official-families-loot.mjs. */
export const OFFICIAL_LOOT_TABLES: readonly string[] = paths;

const entities = catalog.entities as Record<string, { en_US?: string; zh_CN?: string }>;

/** Display name of a vanilla loot table path (without "loot_tables/" or ".json"); undefined for custom tables. */
export function lootTableName(path: string, locale: SiteLocale): string | undefined {
  const key = "loot." + path;
  if (Object.hasOwn(dictionaries.zh_CN, key)) return message(locale, key);
  const entity = path.startsWith("entities/") ? entities[`minecraft:${path.slice("entities/".length)}`] : undefined;
  if (!entity) return undefined;
  const label = resolveMessage("entity." + path.slice("entities/".length), locale);
  const entityName = label.source ? label.value : entity.en_US ?? entity.zh_CN;
  if (!entityName) return undefined;
  return message(locale, "loot.drops", { name: entityName });
}

/** Groups for the picker, in the order players meet them. */
export const LOOT_TABLE_GROUPS: readonly { id: string; name: string; test: (path: string) => boolean }[] = [
  { id: "chests", name: "loot.group.chests", test: path => path.startsWith("chests/") || path.startsWith("barrels/") || path.startsWith("pots/") || path.startsWith("dispensers/") },
  { id: "gameplay", name: "loot.group.gameplay", test: path => path.startsWith("gameplay/") || path.endsWith("_brush") || path.endsWith("_shear") || path.includes("brushable") || ["entities/cat_gift", "entities/panda_sneeze", "entities/piglin_barter"].includes(path) },
  { id: "spawners", name: "loot.group.spawners", test: path => path.startsWith("spawners/") || path.startsWith("equipment/") || /_(gear|equipment)$/.test(path) || path.startsWith("entities/armor_set_") },
  { id: "entities", name: "loot.group.entities", test: () => true },
];

export function lootTableGroup(path: string) {
  return LOOT_TABLE_GROUPS.find(group => group.test(path))!.id;
}
