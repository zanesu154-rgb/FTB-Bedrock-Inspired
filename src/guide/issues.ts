import { message } from "../i18n/messages";
import { isProjectLocale, projectLabels, type SiteLocale } from "../i18n/registry";
import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import type { Stations } from "../schema/recipe";
import type { Issue } from "../schema/validate";
import { GUIDE_BOOK, guideLines, guideTextWidth, onlyCategory, pageFit } from "./layout";
import { GUIDE_LIMITS, guideParts, guideProblems, partKeys, type Guide } from "./schema";
import { structureView } from "./structure";

type Place = NonNullable<NonNullable<Issue["loc"]>["guide"]>;

/** Everything the editor tells about a guide, except missing translations. */
export function guideIssues(guide: Guide, lang: LangPack, site: SiteLocale, stations?: Stations): Issue[] {
  const text = (locale: string, key: string) => resolveProjectText(lang, locale, key).value;
  const languages = Object.keys(lang).filter(isProjectLocale).filter(locale => Object.values(lang[locale]).some(value => value.trim()));
  const placeOf = (key?: string): Place => {
    const category = guide.categories.find(item => item.titleKey === key || item.id === key);
    const entry = guide.entries.find(item => item.titleKey === key || item.id === key);
    return category ? { kind: "category", id: category.id } : entry ? { kind: "entry", id: entry.id } : { kind: "home" };
  };
  const issues: Issue[] = guideProblems(guide, key => languages.some(locale => text(locale, key).trim()))
    .map(({ code, id }) => ({ severity: "error", code: "guide." + code, message: message(site, "validation.guide." + code, { id: id ?? "" }), loc: { guide: placeOf(id) } }));
  const warn = (code: string, args: Record<string, unknown>, place: Place) =>
    issues.push({ severity: "warning", code: "guide." + code, message: message(site, "validation.guide." + code, args), loc: { guide: place } });

  const icons = guideParts(guide).reduce((sum, part) => sum + (part.kind === "structure" ? structureView(part).cells.length : 0), 0);
  if (icons > GUIDE_LIMITS.structureIcons) warn("heavy", { count: icons, max: GUIDE_LIMITS.structureIcons }, { kind: "home" });
  const only = onlyCategory(guide);
  // Without a text of its own a language shows another one, which has its own warning.
  const own = (locale: string, keys: string[]) => keys.some(key => lang[locale][key]?.trim());
  for (const locale of languages) {
    const language = projectLabels[locale];
    for (const [topic, place] of [[guide, { kind: "home" }], ...only ? [] : guide.categories.map(item => [item, { kind: "category", id: item.id }] as const)] as [{ titleKey: string; introKey: string }, Place][]) {
      const over = guideLines(text(locale, topic.introKey)).length - GUIDE_BOOK.introLines;
      if (over > 0 && own(locale, [topic.introKey])) warn("intro", { name: text(site, topic.titleKey), language, over }, place);
    }
    for (const entry of guide.entries) entry.pages.forEach(({ parts }, page) => {
      const { over } = pageFit(entry, page, lang, locale, stations), keys = parts.flatMap(partKeys);
      // Pages without words of the author are as long in every language, apart from the name of the station.
      if (over && (keys.length ? own(locale, keys) : locale === languages[0])) warn("page", { name: text(site, entry.titleKey), page: page + 1, language, over }, { kind: "entry", id: entry.id, page });
    });
    // Names of a list have one line.
    const lists = [...!only && guide.contents.style === "list" ? guide.categories.map(item => [item, "category"] as const) : [],
      ...guide.categories.flatMap(category => category.contents.style === "list" ? guide.entries.filter(entry => entry.categoryId === category.id).map(item => [item, "entry"] as const) : [])];
    for (const [{ id, titleKey }, kind] of lists) {
      if (own(locale, [titleKey]) && guideTextWidth(text(locale, titleKey)) > GUIDE_BOOK.listName) warn("name", { name: text(locale, titleKey), language }, { kind, id });
    }
  }
  return issues;
}
