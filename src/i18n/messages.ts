import technical from "./technical.json";
import { fallback, siteLanguages, type SiteLocale } from "./registry";
import zh from "./messages/zh_CN.json";
import en from "./messages/en_US.json";

type Dictionary = Record<string, string>;
const files = import.meta.env ? import.meta.glob<Dictionary>("./messages/*.json", { eager: true, import: "default" }) : {};
export const dictionaries: Record<string, Dictionary> = { zh_CN: zh, en_US: en };
for (const [path, dict] of Object.entries(files)) dictionaries[path.split("/").pop()!.slice(0,-5)] = dict;
if (import.meta.env) for (const row of siteLanguages) if (!dictionaries[row.id]) throw Error("Missing dictionary " + row.id);

const params = (value: string) => (value.match(/\{\w+\}|%\d+/g) ?? []).sort().join(",");
function valid(value: string | undefined, base: string) {
  return !!value?.trim() && params(value) === params(base);
}

export function audit(dict: Dictionary, base: Dictionary = zh) {
  return {
    missing: Object.keys(base).filter(k => !dict[k]?.trim()),
    extra: Object.keys(dict).filter(k => !Object.hasOwn(base, k)),
    invalid: Object.keys(base).filter(k => dict[k]?.trim() && (!valid(dict[k], base[k]) || /[\r\n\0]/.test(dict[k]))),
  };
}

export function resolveMessage(key: string, locale: string, tables = dictionaries) {
  for (const id of fallback(locale)) {
    const value = tables[id]?.[key];
    if (typeof value === "string" && valid(value, tables.zh_CN[key] ?? value)) return { value, source: id };
  }
  return { value: zh["ui.missingTranslation"], source: undefined };
}

export function message(locale: SiteLocale = "zh_CN", key: string, args: Record<string, unknown> = {}) {
  return resolveMessage(key, locale).value.replace(/\{(\w+)\}/g, (token, name) =>
    Object.hasOwn(technical, name) ? technical[name as keyof typeof technical] :
      Object.hasOwn(args, name) ? String(args[name]) : token);
}

// Synchronous schema callbacks run outside React. Read the current selection
// when the issue is raised, never when the schema is constructed.
let current: () => SiteLocale = () => "zh_CN";
export function bindSiteLocale(read: () => SiteLocale) { current = read; }
// Only scope synchronous parsing and validation. Never retain a locale over an await.
let selected: SiteLocale | undefined;
export function withUiLocale<T>(locale: SiteLocale | undefined, parse: () => T): T {
  const previous = selected;
  selected = locale ?? previous;
  try { return parse(); } finally { selected = previous; }
}

export function uiText(key: string, args?: Record<string, unknown>, locale = selected ?? current()) {
  return message(locale, key, args);
}

export function defaultText(key: string, bucket: "zh_CN" | "en_US", args?: Record<string, unknown>) {
  return message(bucket, "default." + key, args);
}
