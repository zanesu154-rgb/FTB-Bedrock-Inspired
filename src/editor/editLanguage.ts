import type { LangPack } from "../schema/lang";
import { parseLang } from "../schema/lang";
import type { Condition } from "../schema/quest";
import { conditionWithWhen, defaultConditionText } from "../export/detailUi";
import { customConditionText, type SummaryContext } from "./forms/summaries";

const files = import.meta.glob<string>("../../public/template/Quests_RP/texts/*.lang", { query: "?raw", import: "default", eager: true });
export const editLanguage: LangPack = Object.fromEntries(Object.entries(files).map(([path, raw]) =>
  [path.split("/").pop()!.slice(0, -5), parseLang(raw)]));

export function conditionPlaceholder(entry: Condition, context: SummaryContext) {
  const custom = customConditionText(entry, context);
  if (custom) return custom;
  const { locale, lang, itemNames } = context;
  const text = defaultConditionText(entry, locale, (key, args) => {
    const template = lang?.[locale]?.[key] ?? editLanguage[locale][key] ?? editLanguage.en_US[key] ?? key;
    return template.replace(/%(\d+)/g, (match, n) => args[Number(n) - 1] ?? match);
  }, itemNames);
  return conditionWithWhen(text, entry, locale, itemNames).replace(/§[0-9a-z]/gi, "");
}
