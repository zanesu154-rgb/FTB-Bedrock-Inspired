import { ENERGY_ENTITY } from "../schema/energy";
import { releaseIdFor } from "../skin/vanilla-icons";
import type { QuestConfig } from "../schema/quest";
import type { Issue } from "../schema/validate";
import { isVanillaKey, mergePackResources, type PackCatalog } from "./mainPack";

export type PackReferenceLocation = { id: string; key: string; loc: NonNullable<Issue["loc"]> };

/** Walk all nested settings as well as conditions, filters, reward groups and bounties. */
export function resourceReferences(config: QuestConfig, missing: ReadonlySet<string> | ((key: string) => boolean), uploads?: ReadonlySet<string>): PackReferenceLocation[] {
  if (typeof missing !== "function" && !missing.size) return [];
  const result: PackReferenceLocation[] = [];
  const walk = (value: unknown, loc: NonNullable<Issue["loc"]>, field = "", entity = false) => {
    if (typeof value === "string") {
      // Tags, signal IDs, commands and language keys are not resource definitions even if their text matches an ID.
      if (!/(?:^|\.)(?:itemIds?|blockIds?|entityIds?|dimensionId|biomeId|structureId|dimension|biome|icon|iconIds|texture)(?:\.\d+)?$/.test(field)) return;
      const icon = /(?:^|\.)(?:icon|iconIds)(?:\.|$)/.test(field);
      if (icon && uploads?.has(value)) return;
      const world = /(?:^|\.)(dimension|biome|structure)(?:Id)?(?:\.\d+)?$/.exec(field)?.[1];
      const key = world ? world + ":" + value : entity ? `entity:${value}` : icon ? releaseIdFor(value) ?? value : value;
      if (typeof missing === "function" ? missing(key) : missing.has(key)) result.push({ id: value, key, loc: { ...loc, field } });
    } else if (Array.isArray(value)) value.forEach((entry, i) => walk(entry, loc, field ? `${field}.${i}` : String(i), entity));
    else if (value && typeof value === "object") {
      // Without a block the condition names no resource, yet it still needs the pack.
      if (["nearby_energy", "active_multiblock"].includes((value as { type?: string }).type ?? "")) walk(ENERGY_ENTITY, loc, `${field}.entityId`, true);
      for (const [key, entry] of Object.entries(value)) {
      const type = (value as { type?: string }).type;
      const entityField = key === "entityId" || key === "entityIds" || (key === "anyOf" && (type === "kill" || type === "interact_entity"));
      walk(entry, loc, field ? `${field}.${key}` : key, entityField);
      }
    }
  };
  const { campaigns, ...book } = config;
  walk(book, {});
  for (const campaign of campaigns) {
    const { chapters, quests, ...settings } = campaign;
    walk(settings, { campaignId: campaign.id });
    for (const chapter of chapters) {
      const { pages, ...settings } = chapter;
      walk(settings, { campaignId: campaign.id, chapterId: chapter.id });
      for (const page of pages) walk(page, { campaignId: campaign.id, chapterId: chapter.id, pageId: page.id });
    }
    for (const quest of quests) walk(quest, { campaignId: campaign.id, chapterId: quest.chapterId, pageId: quest.pageId, questId: quest.id });
  }
  return result;
}

export function removePack(catalog: PackCatalog, id: string): PackCatalog {
  const selected = catalog.packs.find(pack => pack.id === id);
  if (!selected) return catalog;
  const packs = selected.kind === "main" ? [] : catalog.packs.filter(pack => pack.id !== id);
  const remaining = mergePackResources(packs);
  const removed = Object.keys(mergePackResources(catalog.packs)).filter(key => !remaining[key]);
  const available = new Set(Object.keys(remaining));
  return { packs, legacyAddons: selected.kind === "main" ? [] : catalog.legacyAddons,
    removedIds: [...new Set([...catalog.removedIds, ...removed])].filter(id => !available.has(id) && !isVanillaKey(id)) };
}

export function packRemovalReferences(config: QuestConfig, catalog: PackCatalog, id: string, uploads?: ReadonlySet<string>) {
  const after = removePack(catalog, id);
  return resourceReferences(config, new Set(after.removedIds.filter(key => !catalog.removedIds.includes(key))), uploads);
}
