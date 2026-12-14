import { fallback, type SiteLocale } from "../i18n/registry";
import type { LangPack } from "./lang";
import { isLangKey, type QuestConfig } from "./quest";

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
        if (field === "titleKey" || field === "textKey") single.add(child);
      }
    }
  }
  visit(config);
  return { single, descriptions };
}

export function multilineKeys(config: QuestConfig) {
  const { single, descriptions } = references(config);
  for (const key of single) descriptions.delete(key);
  return descriptions;
}

const reserved = /^(?:tzgq\.(?:ui|nav|toast|hover|detail|sidebar)|ba|item|tile|entity|minecraft)\./;
export function projectKeys(config: QuestConfig, lang: LangPack) {
  const { single, descriptions } = references(config);
  if (Object.values(lang).some(table => Object.hasOwn(table, "pack.name"))) single.add("pack.name");
  return [...new Set([...single, ...descriptions])].filter(key =>
    isLangKey(key) && !reserved.test(key) &&
    !key.split(".").some(part => ["__proto__", "prototype", "constructor"].includes(part))).sort();
}
