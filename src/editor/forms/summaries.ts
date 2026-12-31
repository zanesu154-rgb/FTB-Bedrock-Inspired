import { anyOfName, builtText, detailName, enchantedText, energyText, multiblockText, nearbyText, sameItemText, signed } from "../../export/detailUi";
import { message } from "../../i18n/messages";
import { conditionTargets, groupName, isAnyOf } from "../../schema/anyOf";
import { withWhen } from "../../export/whenText";
import type { LangPack } from "../../schema/lang";
import { lootTableName } from "../lootTables";
import { normalizeLootTable, type Condition, type LeafReward, type Reward } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import type { ItemNames } from "../mainPack";

import { catalogLocale, type SiteLocale as Locale } from "../../i18n/registry";
import { pickerName } from "../resourceNames";
import { resolveProjectText } from "../../schema/projectText";
export type SummaryContext = { locale: Locale; projectLocale?: Locale; itemNames?: ItemNames; lang?: LangPack };

const isEntityType = (type: string) => (type === "kill" || type === "tame" || type === "breed") || type === "interact_entity";
const isItemType = (type: string) => type === "item" || type === "collect" || type === "break_block" || type === "place_block" || type === "nearby_block" || type === "nearby_energy" || type === "active_multiblock" || type === "enchanted_item" || type === "use_item";

export function resourceName(id: string, type: string, { lang, locale, itemNames }: SummaryContext) {
  const imported = itemNames?.[isEntityType(type) ? "entity:" + id : id];
  if ((isItemType(type) || isEntityType(type)) && (imported?.en_US || imported?.zh_CN)) {
    const name = detailName(id, type, itemNames);
    if (name) return name[catalogLocale(locale) === "zh_CN" ? 1 : 0];
  }
  const categories = isEntityType(type) ? ["entity"] : type === "reach_biome" ? ["biome"] :
    type === "reach_dimension" ? ["dimension"] : ["item", "tile"];
  for (const category of categories) {
    const strings = lang?.[locale];
    const short = id.replace(/^minecraft:/, "");
    const name = strings?.[`${category}.${id}.name`] ?? strings?.[`${category}.${id}`]
      ?? strings?.[`${category}.${short}.name`] ?? strings?.[`${category}.${short}`];
    if (name) return name;
    if (id.startsWith("minecraft:")) {
      const official = pickerName(category + "/" + short, locale);
      if (official) return official;
    }
  }
  return detailName(id, type, itemNames)?.[catalogLocale(locale) === "zh_CN" ? 1 : 0] ?? id;
}

export function customConditionText(entry: Condition, { lang, locale, projectLocale }: SummaryContext) {
  if (!lang || !entry.textKey) return "";
  const { value } = resolveProjectText(lang, projectLocale ?? locale, entry.textKey);
  return value.replace(/%1(?!\d)/g, String("count" in entry ? entry.count : 1));
}

export function conditionSummary(condition: Condition, context: SummaryContext): string {
  const custom = customConditionText(condition, context);
  if (custom) return custom;
  const single = (id: string) => resourceName(id, condition.type, context);
  const anyOf = conditionTargets(condition).length > 1 || Boolean(groupName(condition));
  const name = (id: string) => anyOf ? anyOfName(condition, context.locale, context.itemNames, single) : single(id);
  let label: string;
  let target = "";
  let count = 0;
  switch (condition.type) {
    case "collect":
      if (condition.sameItem && isAnyOf(condition)) return sameItemText(condition, context.locale, single);
      label = condition.consume ? "ui.submitCountNameConsumed" : "ui.collectCountName";
      target = name(condition.itemId);
      count = condition.count;
      break;
    case "tame":
    case "breed":
      label = condition.type === "breed" ? "ui.breed.summary" : "ui.tame.summary";
      target = condition.family ? groupName(condition)?.[catalogLocale(context.locale)] ?? condition.family :
        condition.entityId ? name(condition.entityId) : uiText("ui.tame.any", context.locale);
      count = condition.count;
      break;
    case "kill":
      if (condition.family) {
        label = "ui.defeatCountNameFamilyEntities";
        target = groupName(condition)?.[catalogLocale(context.locale)] ?? condition.family;
      } else {
        label = "ui.defeatCountName";
        target = name(condition.entityId ?? "");
      }
      count = condition.count;
      break;
    case "break_block":
      label = "ui.breakCountName";
      target = name(condition.blockId);
      count = condition.count;
      break;
    case "nearby_block":
      return nearbyText(condition, context.locale, name(condition.blockId),
        condition.dimensionId && resourceName(condition.dimensionId, "reach_dimension", context));
    case "enchanted_item":
      return enchantedText(condition, context.locale, condition.itemId && name(condition.itemId));
    case "nearby_energy":
      return energyText(condition, context.locale, condition.blockId && name(condition.blockId),
        condition.dimensionId && resourceName(condition.dimensionId, "reach_dimension", context));
    case "active_multiblock":
      return multiblockText(condition, context.locale, condition.blockId && name(condition.blockId),
        condition.dimensionId && resourceName(condition.dimensionId, "reach_dimension", context));
    case "build_structure":
      return builtText(condition, context.locale, condition.dimensionId && resourceName(condition.dimensionId, "reach_dimension", context));
    case "place_block":
      label = "ui.placeCountName";
      target = name(condition.blockId);
      count = condition.count;
      break;
    case "interact_entity":
      label = "ui.interactWithNameCountTimes";
      target = name(condition.entityId);
      count = condition.count;
      break;
    case "use_item":
      label = "ui.useNameCountTimes";
      target = name(condition.itemId);
      count = condition.count;
      break;
    case "reach_dimension":
      label = "ui.reachName";
      target = name(condition.dimensionId);
      break;
    case "reach_biome":
      label = "ui.reachTheNameBiome";
      target = name(condition.biomeId);
      break;
    case "reach_height":
      label = condition.direction === "above" ? "ui.reachYCount" : "ui.reachYCount2";
      count = condition.y;
      break;
    case "enter_structure": {
      const names = context.itemNames?.["structure:" + condition.structureId];
      return message(context.locale, "ui.structure.summary", {
        name: names?.[catalogLocale(context.locale)] ?? names?.en_US ?? names?.zh_CN ?? condition.structureId, radius: condition.radius ?? 32,
      });
    }
    case "reach_area": {
      const dim = resourceName(condition.dimensionId, "reach_dimension", context);
      return uiText("ui.reachNameMinToMax", context.locale)
        .replace("{name}", () => dim)
        .replace("{min}", () => condition.min.join(", "))
        .replace("{max}", () => condition.max.join(", "));
    }
    case "has_tag":
      label = "ui.haveTagName";
      target = condition.tag;
      break;
    case "scoreboard":
      label = "ui.nameScoreCount";
      target = condition.objective;
      count = condition.min;
      break;
    case "script_event":
      label = "ui.receiveSignalName";
      target = condition.eventId;
      break;
    case "checkmark":
      label = "ui.checkOffManually";
      break;
  }
  const sentence = uiText(label, context.locale).replace("{count}", String(count)).replace("{name}", () => target);
  return withWhen(sentence, "when" in condition ? condition.when : undefined, context.locale,
    (id, kind) => resourceName(id, kind === "item" ? "item" : kind === "dimension" ? "reach_dimension" : "reach_biome", context),
    condition.type === "use_item" ? { item: target, n: count } : undefined);
}

export function leafRewardSummary(reward: LeafReward, context: SummaryContext): string {
  if (reward.type === "bundle") {
    const name = context.lang && resolveProjectText(context.lang, context.projectLocale ?? context.locale, reward.textKey).value.trim();
    return message(context.locale, "ui.bundle.summary", { name: name || "…", n: reward.items.length });
  }
  if (reward.type === "item") {
    return uiText("ui.countName", context.locale).replace("{count}", String(reward.count))
      .replace("{name}", () => resourceName(reward.itemId, "item", context));
  }
  if (reward.type === "xp") {
    return uiText(reward.unit === "points" ? "ui.countXPPoints" : "ui.countXPLevels", context.locale)
      .replace("{count}", String(reward.amount));
  }
  if (reward.type === "scoreboard") {
    const name = context.lang && reward.textKey && resolveProjectText(context.lang, context.projectLocale ?? context.locale, reward.textKey).value.trim();
    return `${name || reward.objective} ${signed(reward.amount)}`;
  }
  if (reward.type === "command") {
    const label = context.lang && resolveProjectText(context.lang, context.projectLocale ?? context.locale, reward.textKey).value.trim();
    return label || reward.command || uiText("ui.commandReward", context.locale);
  }
  return uiText("ui.lootTableName", context.locale).replace("{name}", () => {
    const path = normalizeLootTable(reward.table);
    return lootTableName(path, context.locale) ?? path;
  });
}

export function rewardSummary(reward: Reward, context: SummaryContext): string {
  if (reward.type === "random") {
    return uiText("ui.randomReward1OfCount", context.locale).replace("{count}", String(reward.pool.length));
  }
  if (reward.type === "choice") {
    return uiText("ui.choose1OfCount", context.locale).replace("{count}", String(reward.options.length));
  }
  return leafRewardSummary(reward, context);
}

export function listSummary<T>(entries: readonly T[], describe: (entry: T) => string, locale: Locale) {
  if (!entries.length) return uiText("ui.none", locale);
  const first = describe(entries[0]);
  return entries.length === 1 ? first :
    uiText("ui.firstCountTotal", locale).replace("{count}", String(entries.length)).replace("{first}", () => first);
}
