import type { ImportedResource, ImportedResources, PackReference } from "../editor/mainPack";
import { resourceReferences } from "../editor/packReferences";
import { normalizeLootTable, type QuestConfig } from "../schema/quest";

type Checkable = "item" | "block" | "entity" | "dimension";
type Probe = { kind: Checkable; id: string; packs: number[] };
/** Both probe.packs and undetectable are indexes into the chapter-local packs array. */
export type ChapterRequirement = { packs: PackReference[]; probes: Probe[]; undetectable: number[] };
export type ChapterRequirements = ReturnType<typeof chapterRequirements>;

export function requiresAllAddons(config: QuestConfig, legacy = false) {
  return config.addonDependencyMode === undefined ? legacy : config.addonDependencyMode === "required";
}

export function packLabel(pack: PackReference) {
  const { name, version } = pack.addon ?? pack;
  return version ? `${name} · ${version.join(".")}` : name;
}

export function addonLabels(packs: readonly PackReference[]) {
  return [...new Set(packs.map(packLabel))];
}

export const packKey = (pack: PackReference) => pack.uuid ?? pack.name;
const proxyRank = (resource: ImportedResource) => (resource.technical ? "1" : "0") + resource.id + ":" + resource.kind;

function buildRequirement(used: Set<ImportedResource>, proxies: Map<string, ImportedResource>): ChapterRequirement {
  const packs: PackReference[] = [];
  const indexes = new Map<string, number>();
  const probes = new Map<string, Probe>();
  const undetectable = new Set<number>();
  for (const resource of used) {
    for (const pack of resource.packs) {
      const key = packKey(pack);
      const index = indexes.get(key) ?? packs.length;
      if (!indexes.has(key)) {
        indexes.set(key, index);
        packs.push(pack);
      }
      const target = resource.kind === "structure" || resource.kind === "biome" ? proxies.get(key) : resource;
      if (!target || target.kind === "structure" || target.kind === "biome") {
        undetectable.add(index);
        continue;
      }
      const probeKey = target.kind + ":" + target.id;
      const probe: Probe = probes.get(probeKey) ?? { kind: target.kind, id: target.id, packs: [] };
      if (!probe.packs.includes(index)) probe.packs.push(index);
      probes.set(probeKey, probe);
    }
  }
  return { packs, probes: [...probes.values()], undetectable: [...undetectable] };
}

export function chapterRequirements(config: QuestConfig, resources: ImportedResources = {}): Record<string, Record<string, ChapterRequirement>> {
  const catalog = Object.values(resources);
  if (!catalog.length) return {};
  const proxies = new Map<string, ImportedResource>();
  const tables = new Map<string, ImportedResource[]>();
  for (const resource of catalog) {
    for (const table of resource.lootTables ?? []) {
      const entries = tables.get(table) ?? [];
      entries.push(resource);
      tables.set(table, entries);
    }
    if (resource.kind !== "item" && resource.kind !== "block" && resource.kind !== "entity") continue;
    for (const pack of resource.packs) {
      const key = packKey(pack);
      const current = proxies.get(key);
      if (!current || proxyRank(resource) < proxyRank(current)) proxies.set(key, resource);
    }
  }

  const campaigns = new Map<string, Map<string, Set<ImportedResource>>>();
  function add(campaignId: string, chapterId: string, resource: ImportedResource) {
    if (!resource.packs.length) return;
    const chapters = campaigns.get(campaignId) ?? new Map<string, Set<ImportedResource>>();
    const used = chapters.get(chapterId) ?? new Set<ImportedResource>();
    used.add(resource);
    chapters.set(chapterId, used);
    campaigns.set(campaignId, chapters);
  }

  // Use the same typed catalog keys as pack removal and export, including alternatives,
  // event filters and nested rewards. Artwork alone never gates gameplay.
  for (const { loc, key } of resourceReferences(config, key => Object.hasOwn(resources, key))) {
    const { campaignId, chapterId, questId, field } = loc;
    if (!campaignId || !chapterId || !questId || !field || !/^(conditions|rewards)\./.test(field)) continue;
    if (/\.(icon|iconIds|texture)(\.|$)/.test(field)) continue;
    add(campaignId, chapterId, resources[key]);
  }

  if (tables.size) for (const campaign of config.campaigns) {
    for (const quest of campaign.quests) for (const reward of quest.rewards) {
      const leaves = reward.type === "choice" ? reward.options :
        reward.type === "random" ? reward.pool.map(entry => entry.reward) : [reward];
      for (const leaf of leaves) if (leaf.type === "loot_table") {
        for (const resource of tables.get(normalizeLootTable(leaf.table)) ?? []) add(campaign.id, quest.chapterId, resource);
      }
    }
  }
  return Object.fromEntries([...campaigns].map(([campaignId, chapters]) => [
    campaignId, Object.fromEntries([...chapters].map(([chapterId, used]) => [chapterId, buildRequirement(used, proxies)])),
  ]));
}
