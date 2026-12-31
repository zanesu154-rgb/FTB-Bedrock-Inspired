import { resourceReferences } from "../editor/packReferences";
import type { ImportedResource, ImportedResources, PackReference } from "../editor/mainPack";
import type { QuestConfig } from "../schema/quest";
import { releaseIdFor } from "../skin/vanilla-icons";
import { entityReleaseKey } from "./releaseIcons";
import { anyOfKind, conditionTargets } from "../schema/anyOf";

export function usedImportedResources(config: QuestConfig, resources?: ImportedResources, uploads?: ReadonlySet<string>) {
  const used = new Map<string, ImportedResource>();
  const add = (key: string) => {
    const resource = resources?.[key];
    if (resource) used.set(key, resource);
  };
  const icon = (id: string) => { if (!uploads?.has(id)) add(releaseIdFor(id) ?? id); };
  for (const { icon } of [...config.guide?.categories ?? [], ...config.guide?.entries ?? []]) add(icon);
  for (const campaign of config.campaigns) {
    campaign.chapters.forEach(chapter => icon(chapter.icon));
    for (const quest of campaign.quests) {
      icon(quest.icon);
      quest.iconIds?.forEach(icon);
      for (const condition of quest.conditions) {
        if (condition.type === "collect" || condition.type === "use_item") add(condition.itemId);
        if (condition.type === "break_block" || condition.type === "place_block" || condition.type === "nearby_block") add(condition.blockId);
        if (condition.type === "enchanted_item" && condition.itemId) add(condition.itemId);
        if ((condition.type === "nearby_energy" || condition.type === "active_multiblock") && condition.blockId) add(condition.blockId);
        if (((condition.type === "kill" || condition.type === "tame" || condition.type === "breed") || condition.type === "interact_entity") && condition.entityId) add(entityReleaseKey(condition.entityId));
        // Alternatives from a main pack also make that pack a dependency.
        const kind = anyOfKind(condition);
        for (const id of conditionTargets(condition).slice(1)) add(kind === "entity" ? entityReleaseKey(id) : id);
      }
      for (const reward of quest.rewards) if (reward.type === "item") add(reward.itemId);
    }
  }
  // Includes nested reward choices/lotteries, filters, bounty and chapter/page settings.
  for (const ref of resourceReferences(config, new Set(Object.keys(resources ?? {})))) {
    if (/(?:^|\.)(?:icon|iconIds)(?:\.|$)/.test(ref.loc.field ?? "") && uploads?.has(ref.id)) continue;
    add(ref.key);
  }
  return used;
}

export function requiredMainPacks(resources: Iterable<ImportedResource>): PackReference[] {
  const packs = new Map<string, PackReference>();
  for (const resource of resources) for (const pack of resource.packs) packs.set(pack.uuid ?? pack.name, pack);
  return [...packs.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function importedIconBytes(url: string) {
  const encoded = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(url)?.[1];
  if (encoded) return Uint8Array.from(atob(encoded), byte => byte.charCodeAt(0));
}

export function importedIconTexture(key: string) {
  const kind = key.startsWith("entity:") ? "entity" : "item";
  const [namespace, name] = key.replace(/^entity:/, "").split(":");
  return `textures/tzgq/imported/${kind}/${namespace}/${name}`;
}
