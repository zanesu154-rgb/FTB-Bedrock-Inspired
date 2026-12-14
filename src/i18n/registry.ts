import locales from "./locales.json";

export type SiteLocale = keyof typeof locales;
type Entry = { label: string; tag: string; html: string; aliases: string[]; primary: string; published: boolean; source: string; notice?: string };
export function languages<K extends string>(data: Record<K, Entry>) {
  const rows = (Object.keys(data) as K[]).map(id => ({ id, ...data[id] }));
  for (const values of [rows.map(r => r.tag), rows.flatMap(r => r.aliases), rows.map(r => r.primary).filter(Boolean)]) {
    if (new Set(values).size !== values.length) throw Error("Ambiguous language registry");
  }
  return rows;
}

export const registered = languages(locales);
export const siteLanguages = registered.filter(r => r.published);
export function fallback(id: SiteLocale): SiteLocale[];
export function fallback(id: string): string[];
export function fallback(id: string) { return [...new Set([id, "en_US", "zh_CN"])]; }
export const projectLocale = (id: string): SiteLocale => isProjectLocale(id) ? id : "en_US";
export const baseLocales = ["en_US", "zh_CN"] as const;
export const catalogLocale = (id: string) => baseLocales.find(code => code === id) ?? baseLocales[0];

export function matchLocale<K extends string>(tags: readonly string[], rows: (Entry & { id: K })[]) {
  for (const raw of tags) {
    try {
      const tag = new Intl.Locale(raw.replaceAll("_", "-"));
      const match = rows.find(r => r.tag === tag.baseName) ?? rows.find(r => r.aliases.includes(tag.baseName))
        ?? rows.find(r => r.primary === tag.language);
      if (match) return match.id;
    } catch { /* Ignore malformed browser preferences. */ }
  }
  return "en_US" as const;
}

export function initialSiteLocale(): SiteLocale {
  if (typeof window === "undefined") return "zh_CN";
  try {
    const saved = localStorage.getItem("tzgq.siteLocale");
    const selected = siteLanguages.find(r => r.id === saved);
    if (selected) return selected.id;
  } catch { /* Private browsing can deny access. */ }
  const { languages, language } = window.navigator;
  return matchLocale(languages?.length ? languages : [language], siteLanguages);
}

export const projectLabels = Object.fromEntries(registered.map(({ id, label }) =>
  [id, "short" in locales[id] ? locales[id].short : label])) as Record<SiteLocale, string>;
export function isProjectLocale(code: string): code is keyof typeof projectLabels {
  return Object.hasOwn(projectLabels, code);
}
