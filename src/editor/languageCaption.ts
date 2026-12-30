import { partKeys, type Guide } from "../guide/schema";
import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import type { QuestConfig, Reward } from "../schema/quest";
import { recipeTextKeys } from "../schema/recipe";
import { structureTextKeys } from "../schema/questStructures";

export type CaptionParts = {
  type: "ui.packName" | "ui.campaign" | "ui.group" | "ui.chapter" | "ui.page" | "ui.quest" | "ui.bounty" | "ui.recipe.station" | "ui.guide" | "ui.guide.category" | "ui.guide.entry";
  name: string;
  field: "ui.packName" | "ui.title" | "ui.description" | "ui.conditions" | "ui.rewards" | "ui.recipes" | "ui.guide.image" | "ui.guide.structure" | "ui.toast.title" | "ui.guide.intro" | "ui.guide.heading" | "ui.guide.text";
};

function titled(lang: LangPack, locale: string, titleKey: string, id: string) {
  return resolveProjectText(lang, locale, titleKey).value || id;
}

function rewardMatches(reward: Reward, key: string): boolean {
  if (reward.textKey === key) return true;
  if (reward.type === "random") return reward.pool.some(entry => entry.reward.textKey === key);
  if (reward.type === "choice") return reward.options.some(option => option.textKey === key);
  return false;
}

function guideCaption(guide: Guide, lang: LangPack, locale: string, key: string): CaptionParts | undefined {
  for (const [type, id, topic] of [["ui.guide", "", guide] as const, ...guide.categories.map(item => ["ui.guide.category", item.id, item] as const)]) {
    if (topic.titleKey === key || topic.introKey === key) return { type, name: titled(lang, locale, topic.titleKey, id), field: topic.titleKey === key ? "ui.title" : "ui.guide.intro" };
    if (topic.headingKey === key) return { type, name: titled(lang, locale, topic.titleKey, id), field: "ui.guide.heading" };
  }
  for (const entry of guide.entries) {
    const name = titled(lang, locale, entry.titleKey, entry.id);
    if (entry.titleKey === key) return { type: "ui.guide.entry", name, field: "ui.title" };
    for (const [page, { parts }] of entry.pages.entries()) {
      const part = parts.find(item => partKeys(item).includes(key));
      if (part) return { type: "ui.guide.entry", name: entry.pages.length > 1 ? `${name} ${page + 1}` : name, field: part.kind === "recipe" ? "ui.recipes" : part.kind === "image" ? "ui.guide.image" : part.kind === "structure" ? "ui.guide.structure" : "ui.guide.text" };
    }
  }
}

/** Readable language-panel label: type, project name, and field. The storage key stays out of the label. */
export function languageCaption(config: QuestConfig, lang: LangPack, locale: string, key: string): CaptionParts | undefined {
  if (key === "pack.name") return { type: "ui.packName", name: "", field: "ui.packName" };
  if (config.guide) return guideCaption(config.guide, lang, locale, key);
  for (const campaign of config.campaigns) {
    if (campaign.titleKey === key) return { type: "ui.campaign", name: titled(lang, locale, campaign.titleKey, campaign.id), field: "ui.title" };
    for (const group of campaign.chapterGroups ?? []) {
      if (group.titleKey === key) return { type: "ui.group", name: titled(lang, locale, group.titleKey, group.id), field: "ui.title" };
    }
    for (const chapter of campaign.chapters) {
      const page = chapter.pages.find(p => p.titleKey === key);
      if (page) return { type: "ui.page", name: titled(lang, locale, key, page.id), field: "ui.title" };
      if (chapter.titleKey === key) return { type: "ui.chapter", name: titled(lang, locale, chapter.titleKey, chapter.id), field: "ui.title" };
    }
    for (const quest of campaign.quests) {
      const name = titled(lang, locale, quest.titleKey, quest.id);
      if (quest.titleKey === key) return { type: "ui.quest", name, field: "ui.title" };
      if (quest.toast?.headingKey === key || quest.toast?.nameKey === key) return { type: "ui.quest", name, field: "ui.toast.title" };
      if (quest.descriptionKey === key) return { type: "ui.quest", name, field: "ui.description" };
      if (quest.conditions.some(condition => condition.textKey === key)) return { type: "ui.quest", name, field: "ui.conditions" };
      if (structureTextKeys(quest).includes(key)) return { type: "ui.quest", name, field: "ui.guide.structure" };
      if (recipeTextKeys(quest).includes(key)) return { type: "ui.quest", name, field: "ui.recipes" };
      if (quest.rewards.some(reward => rewardMatches(reward, key))) return { type: "ui.quest", name, field: "ui.rewards" };
    }
  }
  if (config.stations?.some(station => station.titleKey === key)) return { type: "ui.recipe.station", name: titled(lang, locale, key, key), field: "ui.title" };
  for (const board of config.bounties ?? []) {
    if (board.titleKey === key) return { type: "ui.bounty", name: titled(lang, locale, board.titleKey, "bounty"), field: "ui.title" };
    for (const pool of board.pools) for (const bounty of pool.bounties) {
      const name = titled(lang, locale, bounty.titleKey, bounty.id);
      if (bounty.titleKey === key) return { type: "ui.bounty", name, field: "ui.title" };
      if ([bounty.toast, bounty.failToast].some(toast => toast?.headingKey === key || toast?.nameKey === key)) return { type: "ui.bounty", name, field: "ui.toast.title" };
      if (bounty.descriptionKey === key) return { type: "ui.bounty", name, field: "ui.description" };
      if (bounty.conditions.some(condition => condition.textKey === key)) return { type: "ui.bounty", name, field: "ui.conditions" };
      if (structureTextKeys(bounty).includes(key)) return { type: "ui.bounty", name, field: "ui.guide.structure" };
      if (recipeTextKeys(bounty).includes(key)) return { type: "ui.bounty", name, field: "ui.recipes" };
      if (bounty.rewards.some(reward => rewardMatches(reward, key))) return { type: "ui.bounty", name, field: "ui.rewards" };
    }
  }
}

export function formatLanguageCaption(parts: CaptionParts, text: (key: CaptionParts["type"] | CaptionParts["field"]) => string) {
  if (!parts.name) return text(parts.type);
  return `${text(parts.type)} · ${parts.name} · ${text(parts.field)}`;
}
