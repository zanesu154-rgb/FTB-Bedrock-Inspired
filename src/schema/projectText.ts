import { baseLocales, fallback, isProjectLocale, type SiteLocale } from "../i18n/registry";
import type { LangPack } from "./lang";
import { isLangKey, type QuestConfig } from "./quest";
import { guideParagraphs } from "../guide/schema";

export function resolveProjectText(lang: LangPack, locale: string, key: string): { value: string; source?: SiteLocale } {
  for (const id of fallback(locale)) {
    const table = lang[id];
    if (table && Object.hasOwn(table, key) && table[key].trim()) {
      return { value: table[key], source: id as SiteLocale };
    }
  }
  return { value: "" };
}

// Walk references, never the dictionary itself. A removed quest can leave strings
// behind, and old projects may include unrelated template and resource keys.
function references(config: QuestConfig) {
  const single = new Set<string>();
  const descriptions = new Set<string>();
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    for (const [field, child] of Object.entries(value)) {
      if (typeof child === "object") visit(child);
      else if (typeof child === "string") {
        if (field === "descriptionKey") descriptions.add(child);
        if (field === "titleKey" || field === "textKey" || field === "headingKey" || field === "nameKey") single.add(child);
      }
    }
  }
  visit(config);
  if (config.guide) for (const key of guideParagraphs(config.guide)) { single.delete(key); descriptions.add(key); }
  return { single, descriptions };
}

export function multilineKeys(config: QuestConfig) {
  const { single, descriptions } = references(config);
  for (const key of single) descriptions.delete(key);
  return descriptions;
}

const reserved = /^(?:tzgq\.(?:ui|nav|toast|hover|detail|sidebar)|ba|item|tile|entity|minecraft)\./;
// A page keeps its original key when moved or renamed. Reusing the old ID must
// not make two pages edit the same translation.
export function newPageTitleKey(config: QuestConfig, campaignId: string, chapterId: string, pageId: string) {
  const base = `tzgq.campaign.${campaignId}.page.${chapterId}.${pageId}.title`;
  const used = new Set(config.campaigns.flatMap(c => c.chapters.flatMap(ch => ch.pages.map(p => p.titleKey))));
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
  return key;
}

export function pageName(lang: LangPack, locale: string, page: { id: string; titleKey?: string }) {
  return (page.titleKey && resolveProjectText(lang, locale, page.titleKey).value) || page.id;
}

export function projectKeys(config: QuestConfig, lang: LangPack) {
  const { single, descriptions } = references(config);
  // Blank optional titles stay editable but do not count as missing translations.
  for (const campaign of config.campaigns ?? []) for (const chapter of campaign.chapters ?? []) {
    for (const { titleKey } of chapter.pages ?? []) {
      if (titleKey && !Object.values(lang).some(table => table[titleKey]?.trim())) single.delete(titleKey);
    }
  }
  if (Object.values(lang).some(table => Object.hasOwn(table, "pack.name"))) single.add("pack.name");
  return [...new Set([...single, ...descriptions])].filter(key =>
    isLangKey(key) && !reserved.test(key) &&
    !key.split(".").some(part => ["__proto__", "prototype", "constructor"].includes(part))).sort();
}

/**
 * The language most of the book is written in. Nobody has to choose it: new texts are filled in for several
 * languages, but only the author's own language ends up with all of them.
 */
export function mainLocale(config: QuestConfig, lang: LangPack, keys = projectKeys(config, lang)): SiteLocale {
  let best: SiteLocale = baseLocales[0], most = -1;
  for (const locale of [...new Set([...baseLocales, ...Object.keys(lang)])]) {
    if (!isProjectLocale(locale)) continue;
    const count = keys.filter(key => lang[locale]?.[key]?.trim()).length;
    if (count > most) [best, most] = [locale, count];
  }
  return best;
}

/** Texts missing from the main language and from the ones the author asked to check (docs/spec/i18n.md §5). */
export function translationGaps(config: QuestConfig, lang: LangPack) {
  const keys = projectKeys(config, lang).filter(key => key !== "pack.name" && resolveProjectText(lang, "en_US", key).source);
  return [...new Set([mainLocale(config, lang, keys), ...config.checkedLocales ?? []])]
    .map(locale => ({ locale, keys: keys.filter(key => !lang[locale]?.[key]?.trim()) }))
    .filter(gap => gap.keys.length);
}
