import { dictionaries, message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";

export function pickerName(path: string, locale: SiteLocale) {
  const key = "resource." + path;
  return Object.hasOwn(dictionaries.zh_CN, key) ? message(locale, key) : undefined;
}
