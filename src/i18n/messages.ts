import { fallback, siteLanguages, type SiteLocale } from "./registry";
import zh from "./messages/zh_CN.json";
import en from "./messages/en_US.json";

type Dictionary = Record<string, string>;
const files = import.meta.env ? import.meta.glob<Dictionary>("./messages/*.json", { eager: true, import: "default" }) : {};
export const dictionaries: Record<string, Dictionary> = { zh_CN: zh, en_US: en };
for (const [path, dict] of Object.entries(files)) dictionaries[path.split("/").pop()!.slice(0,-5)] = dict;
for (const row of siteLanguages) if (!dictionaries[row.id]) throw Error("Missing dictionary " + row.id);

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
  return { value: "缺少翻译", source: undefined };
}

export function message(locale: SiteLocale = "zh_CN", key: string, args: Record<string, unknown> = {}) {
  return resolveMessage(key, locale).value.replace(/\{(\w+)\}/g, (token, name) =>
    Object.hasOwn(args, name) ? String(args[name]) : token);
}
