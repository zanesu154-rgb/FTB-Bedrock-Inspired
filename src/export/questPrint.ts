import type { LangPack } from "../schema/lang";
import type { Quest, QuestConfig } from "../schema/quest";

/** The same text for the same content, whatever the order of the fields. */
export const canonical = (value: unknown): string => JSON.stringify(value, (_key, inner: unknown) =>
  inner && typeof inner === "object" && !Array.isArray(inner)
    ? Object.fromEntries(Object.entries(inner).filter(([, child]) => child !== undefined).sort(([left], [right]) => left < right ? -1 : 1)) : inner);

/** Everything of a quest that can be changed in the game (docs/spec/ingame-editor.md §2). */
export const editable = (quest: Quest) => ({
  conditions: quest.conditions, rewards: quest.rewards, deps: [...new Set(quest.deps)].sort(), depMode: quest.depMode ?? "all",
  depCount: quest.depMode === "count" ? quest.depCount : undefined, optional: quest.optional === true,
  repeatable: quest.repeatable?.cooldownSec, autoClaim: quest.autoClaim === true,
});

// 53 bits (cyrb53, public domain): short enough to be kept with every change.
function hash(text: string) {
  let left = 0xdeadbeef, right = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    left = Math.imul(left ^ code, 2654435761);
    right = Math.imul(right ^ code, 1597334677);
  }
  left = Math.imul(left ^ left >>> 16, 2246822507) ^ Math.imul(right ^ right >>> 13, 3266489909);
  right = Math.imul(right ^ right >>> 16, 2246822507) ^ Math.imul(left ^ left >>> 13, 3266489909);
  return (4294967296 * (2097151 & right) + (left >>> 0)).toString(36);
}

/** Tells whether a quest is still the one that was exported. Places, icons and lines do not count. */
export function questPrint(quest: Quest, lang: LangPack) {
  const texts = (key: string) => Object.fromEntries(Object.entries(lang).filter(([, table]) => table?.[key]?.trim()).map(([locale, table]) => [locale, table[key]]));
  return hash(canonical({ ...editable(quest), title: texts(quest.titleKey), about: texts(quest.descriptionKey) }));
}

export const questPrints = (config: QuestConfig, lang: LangPack): Record<string, Record<string, string>> =>
  Object.fromEntries(config.campaigns.map(campaign => [campaign.id, Object.fromEntries(campaign.quests.map(quest => [quest.id, questPrint(quest, lang)]))]));
/** Changes with any of the quests: which export a change in the game was made on. */
export const bookPrint = (config: QuestConfig, lang: LangPack) => hash(canonical(questPrints(config, lang)));
