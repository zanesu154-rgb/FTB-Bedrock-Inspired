import type { ItemNames } from "../editor/mainPack";
import { siteLanguages, type SiteLocale } from "../i18n/registry";
import { dictionaries, uiText } from "../i18n/messages";
import type { LangPack } from "../schema/lang";
import { parseLang, renderLang } from "../schema/lang";

export const gameLocales = [...new Set<SiteLocale>(["en_US", "zh_CN", ...siteLanguages.map(row => row.id)])];
type Table = Record<string, string>;

export function fillLanguage(target: Table, english: Table, chinese: Table, keys: Iterable<string>) {
  const result = { ...target };
  for (const key of keys) {
    const text = [target, english, chinese].map(table => table[key]).find(value => value?.trim() && value !== key);
    if (!text) throw Error(uiText("error.missingGameKey", { key }));
    result[key] = text;
  }
  return result;
}

export function writeLanguages(files: Map<string, Uint8Array>, template: Map<string, Uint8Array>, base: LangPack,
  localizedName: boolean, generate: (locale: SiteLocale, strings: Table) => Table) {
  const fixed = Object.keys(dictionaries.zh_CN).filter(k => k.startsWith("tzgq.ui.") || k.startsWith("ba."));
  const output = new Map<SiteLocale, Table>();
  const required = new Set(fixed);
  const path = (locale: SiteLocale) => `Quests_RP/texts/${locale}.lang`;
  for (const locale of gameLocales) {
    if (locale === "en_US" || locale === "zh_CN") output.set(locale, base[locale]);
    else {
      const local = parseLang(new TextDecoder().decode(template.get(path(locale))));
      const resolved = fillLanguage(local, base.en_US, base.zh_CN, fixed);
      const fallback = { ...base.zh_CN };
      for (const [key, text] of Object.entries(base.en_US)) if (text.trim()) fallback[key] = text;
      output.set(locale, generate(locale, { ...fallback, ...resolved }));
    }
    for (const key of Object.keys(output.get(locale)!)) {
      if (key.startsWith("tzgq.") && (base.en_US[key]?.trim() || base.zh_CN[key]?.trim())) required.add(key);
    }
  }
  const put = (key: string, text: string) => files.set(key, new TextEncoder().encode(text));
  const list = JSON.stringify(gameLocales);
  put("Quests_RP/texts/languages.json", list + "\n");
  if (localizedName) put("Quests_BP/texts/languages.json", list);
  const ordered = fixed.filter(key => key.startsWith("tzgq.ui.")).map(key => key + "=").join("\n");
  for (const [locale, strings] of output) {
    const table = fillLanguage(strings, base.en_US, base.zh_CN, required);
    put(path(locale), renderLang(ordered, table));
    if (localizedName) put(`Quests_BP/texts/${locale}.lang`, renderLang("", { "pack.name": table["pack.name"] }));
  }
}

// The generator uses the English slot for additional languages until the project
// schema is migrated. Imported names take precedence over bundled vanilla labels.
export function translatedNames(locale: SiteLocale, imported?: ItemNames): ItemNames {
  const result: ItemNames = {};
  for (const [key, name] of Object.entries(dictionaries[locale] ?? {})) {
    const match = /^resource\.(item|entity|dimension|biome)\/(.+)$/.exec(key);
    if (!match) continue;
    const prefix = match[1] === "item" ? "" : match[1] + ":";
    result[prefix + "minecraft:" + match[2]] = { en_US: name };
  }
  return { ...result, ...imported };
}
