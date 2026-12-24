import type { Campaign, QuestConfig } from "../schema/quest";
import type { LangPack } from "../schema/lang";
import { descriptionLinks, replaceLinks, type DescriptionLink } from "../schema/questLinks";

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

const keyOf = ({ type, id }: DescriptionLink) => type + ":" + id;

/** Targets of the journal's "Related" button. Quests with a related section list them there instead. */
export function journalRelated(campaign: Campaign, lang?: LangPack) {
  const titles = targets(campaign);
  const related: Record<string, string[]> = {};
  for (const quest of campaign.quests) {
    if (quest.related) continue;
    const links = new Set<string>();
    for (const strings of Object.values(lang ?? {})) for (const link of descriptionLinks(strings[quest.descriptionKey] ?? "")) {
      if (titles.has(keyOf(link)) && links.size < 6) links.add(keyOf(link));
    }
    if (links.size) related[quest.id] = [...links];
  }
  return related;
}

/** The journal is printed on paper; the other skins write light text on a dark panel. */
export function colorDescriptions(config: QuestConfig, strings: Record<string, string>, journal = true) {
  const seen = new Set<string>();
  const color = journal ? "§9" : "§b";
  for (const campaign of config.campaigns) {
    const titles = targets(campaign);
    for (const { descriptionKey: key } of campaign.quests) {
      if (!strings[key] || seen.has(key)) continue;
      seen.add(key);
      // Descriptions without a link keep every character, as in earlier exports.
      if (!journal && !descriptionLinks(strings[key]).some(link => titles.has(keyOf(link)))) continue;
      strings[key] = replaceLinks(strings[key], link => {
        const title = titles.get(keyOf(link));
        return title === undefined ? undefined : color + (link.caption || strings[title] || link.id) + "§r";
      }, true);
    }
  }
}
