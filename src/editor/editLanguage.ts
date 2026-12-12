import english from "../../public/template/Quests_RP/texts/en_US.lang?raw";
import chinese from "../../public/template/Quests_RP/texts/zh_CN.lang?raw";
import { parseLang } from "../schema/lang";
import type { Condition } from "../schema/quest";
import { conditionWithWhen, defaultConditionText } from "../export/detailUi";
import type { SummaryContext } from "./forms/summaries";

export const editLanguage = { en_US: parseLang(english), zh_CN: parseLang(chinese) };

export function conditionPlaceholder(entry: Condition, { locale, lang, itemNames }: SummaryContext) {
  const text = defaultConditionText(entry, locale, (key, args) => {
    const template = lang?.[locale][key] ?? editLanguage[locale][key] ?? editLanguage.en_US[key] ?? key;
    return template.replace(/%(\d+)/g, (match, n) => args[Number(n) - 1] ?? match);
  }, itemNames);
  return conditionWithWhen(text, entry, locale, itemNames).replace(/§[0-9a-z]/gi, "");
}
