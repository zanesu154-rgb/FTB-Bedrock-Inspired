import { ENTITY_FAMILY_ART, itemFamily } from "../skin/itemFamilies";
import type { Condition, Quest } from "./quest";
import { releaseIdFor } from "../skin/vanilla-icons";

export type AnyOfKind = "item" | "block" | "entity";

type Targeted = Extract<Condition, { type: "collect" | "use_item" | "break_block" | "place_block" | "kill" | "interact_entity" }>;

function isTargeted(condition: Condition): condition is Targeted {
  return ["collect", "use_item", "break_block", "place_block", "kill", "interact_entity"].includes(condition.type);
}

export function anyOfKind(condition: Condition): AnyOfKind | undefined {
  if (condition.type === "collect" || condition.type === "use_item") return "item";
  if (condition.type === "break_block" || condition.type === "place_block") return "block";
  if (condition.type === "kill" || condition.type === "interact_entity") return "entity";
  return undefined;
}

/** Every id the condition matches: the primary id first, then the alternatives, without repeats. */
export function conditionTargets(condition: Condition): string[] {
  if (!isTargeted(condition)) return [];
  const list: (string | undefined)[] =
    condition.type === "collect" || condition.type === "use_item" ? [condition.itemId, ...(condition.itemIds ?? [])]
    : condition.type === "break_block" || condition.type === "place_block" ? [condition.blockId, ...(condition.blockIds ?? [])]
    : [condition.entityId, ...(condition.entityIds ?? [])];
  return [...new Set(list.filter((id): id is string => Boolean(id)))];
}

export function conditionItemTag(condition: Condition): string | undefined {
  return condition.type === "collect" || condition.type === "use_item" ? condition.itemTag : undefined;
}

export function isAnyOf(condition: Condition): boolean {
  return conditionTargets(condition).length > 1 || Boolean(conditionItemTag(condition));
}

/** Ids whose art makes up the carousel in the detail target slot (empty when there is nothing to rotate). */
export function carouselMembers(condition: Condition): { kind: AnyOfKind; ids: string[] } | undefined {
  if (condition.type === "kill" && condition.family) {
    const members = ENTITY_FAMILY_ART[condition.family]?.members ?? [];
    return members.length >= 2 ? { kind: "entity", ids: [...members] } : undefined;
  }
  const kind = anyOfKind(condition);
  const ids = conditionTargets(condition);
  return kind && ids.length >= 2 ? { kind, ids } : undefined;
}

/** Display name of a built-in group or entity family, if the condition uses one. */
export function groupName(condition: Condition): { en_US: string; zh_CN: string } | undefined {
  if (condition.type === "kill" && condition.family) return ENTITY_FAMILY_ART[condition.family]?.name;
  if ("group" in condition) return itemFamily(condition.group)?.name;
  return undefined;
}

/** Stable key used for the carousel strip texture of a condition. */
export function carouselKey(kind: AnyOfKind, ids: readonly string[]): string {
  let hash = 2166136261;
  for (const char of `${kind}|${ids.join(",")}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `anyof_${(hash >>> 0).toString(36)}`;
}

/** The carousel a quest node shares: the first any-of condition whose members include the quest icon. */
export function questCarousel(quest: Pick<Quest, "icon" | "conditions">): { kind: AnyOfKind; ids: string[] } | undefined {
  const icon = releaseIdFor(quest.icon) ?? quest.icon;
  for (const condition of quest.conditions) {
    const members = carouselMembers(condition);
    if (members?.ids.includes(icon)) return members;
  }
  return undefined;
}
