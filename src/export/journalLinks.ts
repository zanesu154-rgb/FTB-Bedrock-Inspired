import { isConfigId, type Campaign, type QuestConfig } from "../schema/quest";
import type { LangPack } from "../schema/lang";

// Resolve only within this campaign. A page or chapter link selects the
// corresponding subset of the journal list rather than opening a graph.
function targets(campaign: Campaign) {
  const titles = new Map<string, string>();
  for (const chapter of campaign.chapters) {
    titles.set("chapter:" + chapter.id, chapter.titleKey);
    for (const page of chapter.pages) titles.set("page:" + page.id, page.titleKey ?? "");
  }
  for (const quest of campaign.quests) titles.set("quest:" + quest.id, quest.titleKey);
  return titles;
}

function format(source: string, titles: Map<string, string>, strings: Record<string, string>, links?: Set<string>) {
  return source.replace(/\\([[(])|(?:\[([^\]\n]+)\])?\((quest|page|chapter):([a-z0-9_]+)\)/g,
    (raw, escaped, caption, type, id) => {
      if (escaped) return escaped;
      const key = type + ":" + id;
      if (!isConfigId(id) || !titles.has(key)) return raw;
      if (links && links.size < 6) links.add(key);
      return "§9" + (caption || strings[titles.get(key)!] || id) + "§r";
    });
}

export function journalRelated(campaign: Campaign, lang?: LangPack) {
  const titles = targets(campaign);
  const related: Record<string, string[]> = {};
  for (const quest of campaign.quests) {
    const links = new Set<string>();
    for (const strings of Object.values(lang ?? {})) format(strings[quest.descriptionKey] ?? "", titles, strings, links);
    if (links.size) related[quest.id] = [...links];
  }
  return related;
}

export function colorDescriptions(config: QuestConfig, strings: Record<string, string>) {
  const seen = new Set<string>();
  for (const campaign of config.campaigns) {
    const titles = targets(campaign);
    for (const { descriptionKey: key } of campaign.quests) {
      if (strings[key] && !seen.has(key)) {
        strings[key] = format(strings[key], titles, strings);
        seen.add(key);
      }
    }
  }
}
