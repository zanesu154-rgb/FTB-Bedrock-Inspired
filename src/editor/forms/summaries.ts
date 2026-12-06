import { detailName } from "../../export/detailUi";
import type { LangPack } from "../../schema/lang";
import type { Condition, Reward } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import type { ItemNames } from "../mainPack";

type Locale = keyof LangPack;
export type SummaryContext = { locale: Locale; itemNames?: ItemNames; lang?: LangPack };

export function resourceName(id: string, type: string, { lang, locale, itemNames }: SummaryContext) {
  const imported = itemNames?.[type === "kill" ? "entity:" + id : id];
  if ((type === "item" || type === "collect" || type === "kill") && (imported?.en_US || imported?.zh_CN)) {
    const name = detailName(id, type, itemNames);
    if (name) return name[locale === "zh_CN" ? 1 : 0];
  }
  const categories = type === "kill" ? ["entity"] : type === "reach_biome" ? ["biome"] :
    type === "reach_dimension" ? ["dimension"] : ["item", "tile"];
  for (const category of categories) {
    const strings = lang?.[locale];
    const short = id.replace(/^minecraft:/, "");
    const name = strings?.[`${category}.${id}.name`] ?? strings?.[`${category}.${id}`]
      ?? strings?.[`${category}.${short}.name`] ?? strings?.[`${category}.${short}`];
    if (name) return name;
  }
  return detailName(id, type, itemNames)?.[locale === "zh_CN" ? 1 : 0] ?? id;
}

export function conditionSummary(condition: Condition, context: SummaryContext): string {
  const name = (id: string) => resourceName(id, condition.type, context);
  let label: string;
  let target = "";
  let count = 0;
  switch (condition.type) {
    case "collect":
      label = condition.consume ? "提交 {count} 个 {name}（会被消耗）" : "收集 {count} 个 {name}";
      target = name(condition.itemId);
      count = condition.count;
      break;
    case "kill":
      label = "击杀 {count} 只 {name}";
      target = name(condition.entityId);
      count = condition.count;
      break;
    case "reach_dimension":
      label = "到达 {name}";
      target = name(condition.dimensionId);
      break;
    case "reach_biome":
      label = "到达 {name} 群系";
      target = name(condition.biomeId);
      break;
    case "checkmark":
      label = "手动勾选完成";
      break;
  }
  return uiText(label, context.locale).replace("{count}", String(count)).replace("{name}", () => target);
}

export function rewardSummary(reward: Reward, context: SummaryContext) {
  if (reward.type === "item") {
    return uiText("{count} 个 {name}", context.locale).replace("{count}", String(reward.count))
      .replace("{name}", () => resourceName(reward.itemId, "item", context));
  }
  return uiText(reward.unit === "points" ? "{count} 点经验" : "{count} 级经验", context.locale)
    .replace("{count}", String(reward.amount));
}

export function listSummary<T>(entries: readonly T[], describe: (entry: T) => string, locale: Locale) {
  if (!entries.length) return uiText("无", locale);
  const first = describe(entries[0]);
  return entries.length === 1 ? first :
    uiText("{first} 等 {count} 项", locale).replace("{count}", String(entries.length)).replace("{first}", () => first);
}
