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
export const fallback = (id: string) => [...new Set([id, "en_US", "zh_CN"])];
// Until project migration, only these two buckets are writable.
export const projectLocale = (id: string) => id === "zh_CN" ? "zh_CN" : "en_US";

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

// Project menus remain limited to the two writable buckets until phase C.
export const projectLabels = { en_US: locales.en_US.label, zh_CN: locales.zh_CN.short };
export function isProjectLocale(code: string): code is keyof typeof projectLabels {
  return Object.hasOwn(projectLabels, code);
}
