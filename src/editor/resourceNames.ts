import { dictionaries, message } from "../i18n/messages";
import type { NameShard } from "../i18n/names";
import { publicUrl } from "../publicUrl";
import { fallback, registered, type SiteLocale } from "../i18n/registry";

export function pickerName(path: string, locale: SiteLocale) {
  const key = "resource." + path;
  return Object.hasOwn(dictionaries.zh_CN, key) ? message(locale, key) : undefined;
}

const loads = new Map<string, Promise<NameShard | undefined>>();
async function load(id: string) {
  const response = await fetch(publicUrl("editor-art/names/" + id + ".json"));
  if (!response.ok) return;
  const data: NameShard = await response.json();
  if (data.locale === id && data.names && registered.some(row => row.id === id && row.source === data.source)) return data;
}

export async function loadNameShards(id: SiteLocale): Promise<Record<string, NameShard>> {
  const rows = await Promise.all(fallback(id).map(code => {
    if (!loads.has(code)) loads.set(code, load(code).catch(() => undefined));
    return loads.get(code)!;
  }));
  return Object.fromEntries(rows.flatMap(row => row ? [[row.locale, row]] : []));
}
