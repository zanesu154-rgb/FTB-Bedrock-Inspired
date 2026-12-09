import { anyOfName, detailName } from "../../export/detailUi";
import { conditionTargets, groupName } from "../../schema/anyOf";
import { whenClause, whenIsActive } from "../../export/whenText";
import type { LangPack } from "../../schema/lang";
import { lootTableName } from "../lootTables";
import { normalizeLootTable, type Condition, type LeafReward, type Reward } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import type { ItemNames } from "../mainPack";

type Locale = keyof LangPack;
export type SummaryContext = { locale: Locale; itemNames?: ItemNames; lang?: LangPack };

const isEntityType = (type: string) => type === "kill" || type === "interact_entity";
const isItemType = (type: string) => type === "item" || type === "collect" || type === "break_block" || type === "place_block" || type === "use_item";

export function resourceName(id: string, type: string, { lang, locale, itemNames }: SummaryContext) {
  const imported = itemNames?.[isEntityType(type) ? "entity:" + id : id];
  if ((isItemType(type) || isEntityType(type)) && (imported?.en_US || imported?.zh_CN)) {
    const name = detailName(id, type, itemNames);
    if (name) return name[locale === "zh_CN" ? 1 : 0];
  }
  const categories = isEntityType(type) ? ["entity"] : type === "reach_biome" ? ["biome"] :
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
  const single = (id: string) => resourceName(id, condition.type, context);
  const anyOf = conditionTargets(condition).length > 1 || Boolean(groupName(condition));
  const name = (id: string) => anyOf ? anyOfName(condition, context.locale, context.itemNames, single) : single(id);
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
      if (condition.family) {
        label = "击杀 {count} 只 {name} 家族实体";
        target = groupName(condition)?.[context.locale] ?? condition.family;
      } else {
        label = "击杀 {count} 只 {name}";
        target = name(condition.entityId ?? "");
      }
      count = condition.count;
      break;
    case "break_block":
      label = "破坏 {count} 个 {name}";
      target = name(condition.blockId);
      count = condition.count;
      break;
    case "place_block":
      label = "放置 {count} 个 {name}";
      target = name(condition.blockId);
      count = condition.count;
      break;
    case "interact_entity":
      label = "与 {name} 交互 {count} 次";
      target = name(condition.entityId);
      count = condition.count;
      break;
    case "use_item":
      label = "使用 {name} {count} 次";
      target = name(condition.itemId);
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
    case "reach_height":
      label = condition.direction === "above" ? "到达 Y ≥ {count}" : "到达 Y ≤ {count}";
      count = condition.y;
      break;
    case "reach_area": {
      const dim = resourceName(condition.dimensionId, "reach_dimension", context);
      return uiText("到达 {name} 的 ({min}) 至 ({max})", context.locale)
        .replace("{name}", () => dim)
        .replace("{min}", () => condition.min.join(", "))
        .replace("{max}", () => condition.max.join(", "));
    }
    case "has_tag":
      label = "拥有标签 {name}";
      target = condition.tag;
      break;
    case "scoreboard":
      label = "{name} 分数达到 {count}";
      target = condition.objective;
      count = condition.min;
      break;
    case "script_event":
      label = "接收信号 {name}";
      target = condition.eventId;
      break;
    case "checkmark":
      label = "手动勾选完成";
      break;
  }
  const sentence = uiText(label, context.locale).replace("{count}", String(count)).replace("{name}", () => target);
  if (!("when" in condition) || !whenIsActive(condition.when)) return sentence;
  const clause = whenClause(condition.when, context.locale, (id, kind) => resourceName(id, kind === "dimension" ? "reach_dimension" : "reach_biome", context));
  return clause ? `${sentence} · ${clause}` : sentence;
}

export function leafRewardSummary(reward: LeafReward, context: SummaryContext): string {
  if (reward.type === "item") {
    return uiText("{count} 个 {name}", context.locale).replace("{count}", String(reward.count))
      .replace("{name}", () => resourceName(reward.itemId, "item", context));
  }
  if (reward.type === "xp") {
    return uiText(reward.unit === "points" ? "{count} 点经验" : "{count} 级经验", context.locale)
      .replace("{count}", String(reward.amount));
  }
  if (reward.type === "command") {
    const label = context.lang?.[context.locale]?.[reward.textKey]?.trim();
    return label || reward.command || uiText("命令奖励", context.locale);
  }
  return uiText("战利品表 {name}", context.locale).replace("{name}", () => {
    const path = normalizeLootTable(reward.table);
    return lootTableName(path, context.locale) ?? path;
  });
}

export function rewardSummary(reward: Reward, context: SummaryContext): string {
  if (reward.type === "random") {
    return uiText("随机奖励（{count} 选 1）", context.locale).replace("{count}", String(reward.pool.length));
  }
  if (reward.type === "choice") {
    return uiText("自选奖励（{count} 选 1）", context.locale).replace("{count}", String(reward.options.length));
  }
  return leafRewardSummary(reward, context);
}

export function listSummary<T>(entries: readonly T[], describe: (entry: T) => string, locale: Locale) {
  if (!entries.length) return uiText("无", locale);
  const first = describe(entries[0]);
  return entries.length === 1 ? first :
    uiText("{first} 等 {count} 项", locale).replace("{count}", String(entries.length)).replace("{first}", () => first);
}
