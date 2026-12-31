import { ENTITY_FAMILY_ART, itemFamily } from "../skin/itemFamilies";
import type { Condition, LeafReward, Quest, Reward } from "./quest";
import { releaseIdFor } from "../skin/vanilla-icons";

export type AnyOfKind = "item" | "block" | "entity";

export type AnyOfCondition = Extract<Condition, { type: "collect" | "use_item" | "enchanted_item" | "break_block" | "place_block" | "nearby_block" | "nearby_energy" | "active_multiblock" | "kill" | "tame" | "breed" | "interact_entity" }>;

export const MAX_ALTERNATIVES = 32;

/** Rewrites the primary id and the alternatives; clears group / tag unless given. */
export function withTargets(entry: AnyOfCondition, primary: string, alternatives: string[], group?: { id: string; tag?: string }): AnyOfCondition {
  const alts = [...new Set(alternatives.filter(id => id && id !== primary))].slice(0, entry.type === "tame" || entry.type === "breed" || entry.type === "nearby_energy" || entry.type === "active_multiblock" ? 7 : MAX_ALTERNATIVES);
  const list = alts.length ? alts : undefined;
  if (entry.type === "collect" || entry.type === "use_item") {
    const { itemIds: _ids, itemTag: _tag, group: _group, ...rest } = entry;
    if (rest.type === "collect" && !list && !group?.tag) delete rest.sameItem;
    return { ...rest, itemId: primary, ...(list ? { itemIds: list } : {}), ...(group?.tag ? { itemTag: group.tag } : {}), ...(group ? { group: group.id } : {}) };
  }
  if (entry.type === "break_block" || entry.type === "place_block" || entry.type === "nearby_block") {
    const { blockIds: _ids, group: _group, ...rest } = entry;
    return { ...rest, blockId: primary, ...(list ? { blockIds: list } : {}), ...(group ? { group: group.id } : {}) };
  }
  if (entry.type === "enchanted_item") {
    const { itemIds: _ids, itemTag: _tag, group: _group, ...rest } = entry;
    return { ...rest, itemId: primary, ...(list ? { itemIds: list } : {}), ...(group?.tag ? { itemTag: group.tag } : {}), ...(group ? { group: group.id } : {}) };
  }
  if (entry.type === "nearby_energy" || entry.type === "active_multiblock") {
    const { blockIds: _ids, ...rest } = entry;
    return { ...rest, blockId: primary, ...(list ? { blockIds: list } : {}) };
  }
  const { entityIds: _ids, ...rest } = entry;
  return { ...rest, entityId: primary, ...(list ? { entityIds: list } : {}) } as AnyOfCondition;
}

export function supportsAnyOf(entry: Condition | Reward | LeafReward): entry is AnyOfCondition {
  if (entry.type === "kill" || entry.type === "tame" || entry.type === "breed") return entry.family === undefined && !!entry.entityId;
  if (entry.type === "nearby_energy" || entry.type === "active_multiblock") return !!entry.blockId;
  if (entry.type === "enchanted_item") return !!entry.itemId;
  return anyOfKind(entry) !== undefined;
}

function isTargeted(condition: Condition): condition is AnyOfCondition {
  return ["collect", "use_item", "enchanted_item", "break_block", "place_block", "nearby_block", "nearby_energy", "active_multiblock", "kill", "tame", "breed", "interact_entity"].includes(condition.type);
}

export function anyOfKind(condition: Condition | Reward | LeafReward): AnyOfKind | undefined {
  if (condition.type === "collect" || condition.type === "use_item" || condition.type === "enchanted_item" && condition.itemId) return "item";
  if (condition.type === "break_block" || condition.type === "place_block" || condition.type === "nearby_block" || (condition.type === "nearby_energy" || condition.type === "active_multiblock") && condition.blockId) return "block";
  if ((condition.type === "kill" || condition.type === "tame" || condition.type === "breed") || condition.type === "interact_entity") return "entity";
  return undefined;
}

/** Every id the condition matches: the primary id first, then the alternatives, without repeats. */
export function conditionTargets(condition: Condition): string[] {
  if (!isTargeted(condition)) return [];
  const list: (string | undefined)[] =
    condition.type === "collect" || condition.type === "use_item" || condition.type === "enchanted_item" ? [condition.itemId, ...(condition.itemIds ?? [])]
    : condition.type === "break_block" || condition.type === "place_block" || condition.type === "nearby_block" || condition.type === "nearby_energy" || condition.type === "active_multiblock" ? [condition.blockId, ...(condition.blockIds ?? [])]
    : [condition.entityId, ...(condition.entityIds ?? [])];
  return [...new Set(list.filter((id): id is string => Boolean(id)))];
}

export function conditionItemTag(condition: Condition): string | undefined {
  return condition.type === "collect" || condition.type === "use_item" || condition.type === "enchanted_item" ? condition.itemTag : undefined;
}

export function isAnyOf(condition: Condition): boolean {
  return conditionTargets(condition).length > 1 || Boolean(conditionItemTag(condition));
}

/** Ids whose art makes up the carousel in the detail target slot (empty when there is nothing to rotate). */
export function carouselMembers(condition: Condition): { kind: AnyOfKind; ids: string[] } | undefined {
  if ((condition.type === "kill" || condition.type === "tame" || condition.type === "breed") && condition.family) {
    const members = ENTITY_FAMILY_ART[condition.family]?.members ?? [];
    return members.length >= 2 ? { kind: "entity", ids: [...members] } : undefined;
  }
  const kind = anyOfKind(condition);
  const ids = conditionTargets(condition);
  return kind && ids.length >= 2 ? { kind, ids } : undefined;
}

/** Display name of a built-in group or entity family, if the condition uses one. */
export function groupName(condition: Condition): { en_US: string; zh_CN: string } | undefined {
  if ((condition.type === "kill" || condition.type === "tame" || condition.type === "breed") && condition.family) return ENTITY_FAMILY_ART[condition.family]?.name;
  if ("group" in condition) return itemFamily(condition.group)?.name;
  return undefined;
}

/** Stable key used for the carousel strip texture of a condition. */
export function carouselKey(kind: AnyOfKind | "icon", ids: readonly string[]): string {
  let hash = 2166136261;
  for (const char of `${kind}|${ids.join(",")}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `anyof_${(hash >>> 0).toString(36)}`;
}

/** The carousel a quest node shares: the first any-of condition whose members include the quest icon. */
export function questCarousel(quest: Pick<Quest, "icon" | "iconIds" | "conditions">): { kind: AnyOfKind | "icon"; ids: string[] } | undefined {
  if (quest.iconIds?.length) return { kind: "icon", ids: [...new Set([quest.icon, ...quest.iconIds])] };
  const icon = releaseIdFor(quest.icon) ?? quest.icon;
  for (const condition of quest.conditions) {
    const members = carouselMembers(condition);
    if (members?.ids.includes(icon)) return members;
  }
  return undefined;
}
