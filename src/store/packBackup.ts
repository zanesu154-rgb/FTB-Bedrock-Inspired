import { strFromU8, unzipSync } from "fflate";
import { usedImportedResources } from "../export/importedIcons";
import { MAIN_PACK_CATALOG, type PackCatalog } from "../editor/mainPack";
import { bountyArtConfig } from "../schema/bounty";
import type { QuestConfig } from "../schema/quest";
import { withoutRecipes } from "../schema/recipe";

/** The backup inside an exported add-on (docs/spec/pack-backup.md). The behavior pack is never sent to other players. */
export const PACK_BACKUP = "Quests_BP/btb_project.json";
export const GUIDE_BACKUP = "Guide_BP/btb_project.json";
/** Largest backup that is unpacked. */
export const PACK_BACKUP_LIMIT = 100 * 1024 * 1024;

/**
 * What a project uses of its imported add-ons: no recipes, loot tables or anything unused, since those belong to
 * their authors and come back with the add-on. Pictures only when the author copies them into the pack anyway.
 */
export function usedCatalog(config: QuestConfig, catalog: PackCatalog, resources: Parameters<typeof usedImportedResources>[1],
  uploads: ReadonlySet<string>, pictures: boolean): PackCatalog {
  const art = bountyArtConfig(config);
  const used = usedImportedResources(art, resources, uploads);
  const drawn = usedImportedResources(withoutRecipes(art), resources, uploads);
  return {
    packs: catalog.packs.map(({ resources, structures, id, name, kind, importedAt, references }) => ({
      id, name, kind, importedAt, ...(references ? { references } : {}),
      resources: Object.fromEntries(Object.entries(resources).filter(([key]) => used.has(key)).map(([key, { icon, lootTables: _, ...resource }]) =>
        [key, { ...resource, ...(icon && pictures && drawn.has(key) ? { icon } : {}) }])),
      structures: Object.fromEntries(Object.entries(structures ?? {}).filter(([, entry]) => used.has("structure:" + entry.id))),
    })),
    legacyAddons: catalog.legacyAddons,
    removedIds: catalog.removedIds.filter(id => used.has(id)),
  };
}

/** The names of the add-ons a backup asks for. */
export function backupAddons(text: string): string[] {
  const blob = (JSON.parse(text) as { blobs?: { logicalId: string; base64: string }[] }).blobs?.find(row => row.logicalId === MAIN_PACK_CATALOG);
  if (!blob) return [];
  const { packs = [], legacyAddons = [] } = JSON.parse(strFromU8(Uint8Array.from(atob(blob.base64), char => char.charCodeAt(0)))) as Partial<PackCatalog>;
  return [...packs.filter(pack => Object.keys(pack.resources).length || Object.keys(pack.structures ?? {}).length).map(pack => pack.name), ...legacyAddons];
}

/**
 * The project backup of an exported add-on. `undefined`: not an add-on at all. Phones may rename an add-on to .zip,
 * so the contents decide. Nothing but the one file is unpacked.
 */
export function readPackBackup(bytes: Uint8Array): { text?: string; error?: "missing" | "large" } | undefined {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return undefined;
  let addon = false, large = false;
  const files = unzipSync(bytes, { filter: ({ name, originalSize }) => {
    if (/(?:^|\/)manifest\.json$/i.test(name) || /\.mcpack$/i.test(name)) addon = true;
    if (!/(?:^|\/)btb_project\.json$/.test(name)) return false;
    addon = true;
    if (originalSize > PACK_BACKUP_LIMIT) large = true;
    return !large;
  } });
  if (!addon) return undefined;
  if (large) return { error: "large" };
  const found = Object.values(files)[0];
  return found ? { text: strFromU8(found) } : { error: "missing" };
}
