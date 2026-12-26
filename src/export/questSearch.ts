import type { Quest, QuestConfig } from "../schema/quest";

export const SEARCH_SCRIPT = "Quests_BP/scripts/generated/search.js";

/** Lowercase, without color codes, each text once. Scripts cannot read translations, so the pack brings its own. */
function searchable(texts: (string | undefined)[]) {
  return [...new Set(texts.flatMap(text => text ? [text.replace(/§./g, "").replace(/\s+/g, " ").trim().toLowerCase()] : []))]
    .filter(Boolean).join("\n");
}

/** Item, block and entity IDs of a condition, including every alternative. */
function idsOf(condition: Quest["conditions"][number]) {
  const ids = new Set<string>();
  JSON.stringify(condition, (key, value) => {
    if (typeof value === "string" && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/i.test(value) && !/key$/i.test(key)) ids.add(value);
    return value;
  });
  return [...ids];
}

/** What the in-game search looks through, in every game language (docs/spec/ingame-search.md §4). */
export function searchSource(config: QuestConfig, details: { id: string; quest: Quest }[], icons: Record<string, string>, languages: Record<string, string>[]) {
  const detailId = new Map(details.map(({ id, quest }) => [quest.titleKey, id]));
  const all = (key: string | undefined) => key ? languages.map(strings => strings[key]) : [];
  const texts = Object.fromEntries(config.campaigns.map(campaign => [campaign.id, {
    chapters: Object.fromEntries(campaign.chapters.map(chapter => [chapter.id, searchable(all(chapter.titleKey))])),
    quests: Object.fromEntries(campaign.quests.map(quest => {
      const id = detailId.get(quest.titleKey);
      return [quest.id, [searchable(all(quest.titleKey)), searchable(quest.conditions.flatMap((condition, index) =>
        [...(id ? all(`tzgq.detail.${id}.condition.${index}`) : []), ...idsOf(condition)]))]];
    })),
  }]));
  return `export const searchTexts = ${JSON.stringify(texts)};\nexport const searchIcons = ${JSON.stringify(icons)};\n`;
}
