import { namedPageKey } from "./pageTitles";
import type { LangPack } from "../schema/lang";
import type { ChapterRequirements } from "./chapterRequirements";
import { conditionItemTag, conditionTargets, isAnyOf } from "../schema/anyOf";
import { exportedEdges } from "../schema/edges";
import { normalizeCommand, normalizeLootTable, questDepMode, questShape, type Condition, type EventWhen, type LeafReward, type Quest, type QuestConfig, type Reward } from "../schema/quest";
import { exclusiveLockedProgress, exclusivePeers } from "../schema/exclusive";
import { chosenLockedProgress } from "../schema/lockedProgress";
import { whenIsActive } from "./whenText";
import { worldStructure } from "./worldStructure";

export function configSource(config: QuestConfig, structures?: Record<string, import("../editor/structureCatalog").Placement>, requirements?: ChapterRequirements, bountyRequirements?: ChapterRequirements[string], lang?: LangPack): string {
  const source = JSON.stringify({ ...canonicalize(config, requirements, lang), structures, bountyRequirements }, null, 2);
  return config.bounties?.length ? `import bounties from "../generated/bounty.js";\nexport default { ...${source}, bounties };\n` :
    `export default ${source};\n`;
}

export function canonicalize(config: QuestConfig, requirements?: ChapterRequirements, lang?: LangPack) {
  return {
    schemaVersion: 2,
    ...(requirements && Object.keys(requirements).length ? { missingChapterPolicy: config.missingChapterPolicy ?? "satisfied" } : {}),
    ...(config.pinActionBar === false ? { pinActionBar: false } : {}),
    ...(config.sounds ? { sounds: config.sounds } : {}),
    campaigns: config.campaigns.map((campaign) => ({
      id: campaign.id,
      titleKey: campaign.titleKey,
      progressMode: campaign.progressMode,
      // Chapter IDs are local to a campaign.
      ...(requirements && Object.hasOwn(requirements, campaign.id) ? { chapterRequirements: requirements[campaign.id] } : {}),
      ...(campaign.lockedProgress ? { lockedProgress: campaign.lockedProgress } : {}),
      chapters: [...campaign.chapters]
        .sort((left, right) => left.order - right.order)
        .map((chapter) => ({
          id: chapter.id,
          titleKey: chapter.titleKey,
          icon: chapter.icon,
          order: chapter.order,
          ...(chapter.requires ? { requires: chapter.requires } : {}),
          ...(chapter.hiddenUntilUnlocked ? { hiddenUntilUnlocked: true } : {}),
          ...(chapter.lockedProgress ? { lockedProgress: chapter.lockedProgress } : {}),
          ...(chapter.completionSound ? { completionSound: chapter.completionSound } : {}),
          ...(chapter.completionToast ? { completionToast: chapter.completionToast } : {}),
          pages: chapter.pages.map((page) => ({
            id: page.id,
            ...(namedPageKey(page, lang) ? { titleKey: page.titleKey } : {}),
            width: page.width,
            height: page.height,
            ...(page.skipWhenEmpty ? { skipWhenEmpty: true } : {}),
            ...(page.visibilityMode && page.visibilityMode !== "all" ? { visibilityMode: page.visibilityMode } : {}),
            edges: exportedEdges(config, campaign.id, chapter.id, page.id).map((edge) => ({
              from: edge.from,
              to: edge.to,
              ...(edge.decorative ? { decorative: true } : {}),
              ...(edge.waypoints?.length ? { waypoints: edge.waypoints.map((point) => ({ x: point.x, y: point.y })) } : {}),
            })),
          })),
        })),
      quests: campaign.quests.map((quest): unknown => {
        const limited = exclusiveLockedProgress(campaign, quest, chosenLockedProgress(campaign, quest));
        return {
          ...canonQuest(quest),
          ...(limited ? { lockedProgress: limited } : {}),
          ...(exclusivePeers(campaign, quest).length ? { exclusiveGroup: quest.exclusiveGroup } : {}),
        };
      }),
    })),
  };
}

export function canonQuest(quest: Quest): Record<string, unknown> {
  return {
    id: quest.id,
    ...(quest.completionSound ? { completionSound: quest.completionSound } : {}),
    chapterId: quest.chapterId,
    pageId: quest.pageId,
    x: quest.x,
    y: quest.y,
    titleKey: quest.titleKey,
    descriptionKey: quest.descriptionKey,
    ...(quest.toast ? { toast: { ...quest.toast } } : {}),
    icon: quest.icon,
    shape: questShape(quest),
    deps: [...quest.deps],
    depMode: questDepMode(quest),
    ...(quest.depMode === "count" ? { depCount: quest.depCount } : {}),
    ...(quest.optional ? { optional: true } : {}),
    ...(quest.reveal ? { reveal: { quests: [...quest.reveal.quests], ...(quest.reveal.mode !== undefined ? { mode: quest.reveal.mode } : {}) } } : {}),
    ...(quest.visibility && quest.visibility !== "visible" ? { visibility: quest.visibility } : {}),
    ...(quest.repeatable ? { repeatable: { cooldownSec: quest.repeatable.cooldownSec } } : {}),
    ...(quest.excludeFromClaimAll ? { excludeFromClaimAll: true } : {}),
    ...(quest.autoClaim ? { autoClaim: true } : {}),
    ...(quest.lockedProgress ? { lockedProgress: quest.lockedProgress } : {}),
    conditions: quest.conditions.map(canonCondition),
    rewards: quest.rewards.map(canonReward),
  };
}

function canonCondition(condition: Condition): unknown {
  const base: Record<string, unknown> = { id: condition.id, type: condition.type };
  if (condition.type === "collect") {
    base.itemId = condition.itemId;
    base.count = condition.count;
    if (condition.sameItem && isAnyOf(condition)) base.sameItem = true;
    if (condition.consume) base.consume = true;
  } else if (condition.type === "kill" || condition.type === "tame" || condition.type === "breed") {
    if (condition.entityId) base.entityId = condition.entityId;
    if (condition.family) base.family = condition.family;
    base.count = condition.count;
  } else if (condition.type === "break_block" || condition.type === "place_block" || condition.type === "nearby_block") {
    base.blockId = condition.blockId;
    if (condition.type === "nearby_block") {
      base.radius = condition.radius;
      if (condition.dimensionId) base.dimensionId = condition.dimensionId;
    }
    base.count = condition.count;
  } else if (condition.type === "enchanted_item") {
    if (condition.itemId) base.itemId = condition.itemId;
    else base.target = condition.target;
    base.enchantments = condition.enchantments.map(({ id, level }) => ({ id, level }));
    if (condition.match && condition.enchantments.length > 1) base.match = condition.match;
    base.count = condition.count;
  } else if (condition.type === "nearby_energy") {
    if (condition.resource) base.resource = condition.resource;
    if (condition.content) base.content = condition.content;
    if (condition.blockId) base.blockId = condition.blockId;
    else base.target = condition.target;
    base.amount = condition.amount;
    base.radius = condition.radius;
    if (condition.dimensionId) base.dimensionId = condition.dimensionId;
  } else if (condition.type === "active_multiblock") {
    if (condition.blockId) base.blockId = condition.blockId;
    base.radius = condition.radius;
    if (condition.dimensionId) base.dimensionId = condition.dimensionId;
  } else if (condition.type === "build_structure") {
    Object.assign(base, worldStructure(condition));
    if (condition.dimensionId) base.dimensionId = condition.dimensionId;
  } else if (condition.type === "interact_entity") {
    base.entityId = condition.entityId;
    base.count = condition.count;
  } else if (condition.type === "use_item") {
    base.itemId = condition.itemId;
    base.count = condition.count;
  }
  const targets = conditionTargets(condition);
  if (targets.length > 1) base.ids = targets;
  const tag = conditionItemTag(condition);
  if (tag) base.itemTag = tag;
  if (condition.type === "reach_dimension") {
    base.dimensionId = condition.dimensionId;
  } else if (condition.type === "reach_biome") {
    base.biomeId = condition.biomeId;
    if (condition.dimensionId) base.dimensionId = condition.dimensionId;
  } else if (condition.type === "reach_height") {
    base.y = condition.y;
    base.direction = condition.direction;
  } else if (condition.type === "enter_structure") {
    base.structureId = condition.structureId;
    base.radius = condition.radius ?? 32;
  } else if (condition.type === "reach_area") {
    base.dimensionId = condition.dimensionId;
    base.min = [...condition.min];
    base.max = [...condition.max];
  } else if (condition.type === "has_tag") {
    base.tag = condition.tag;
  } else if (condition.type === "scoreboard") {
    base.objective = condition.objective;
    base.min = condition.min;
  } else if (condition.type === "script_event") {
    base.eventId = condition.eventId;
  }
  if (condition.textKey) base.textKey = condition.textKey;
  if ("when" in condition && condition.when && whenIsActive(condition.when)) base.when = canonWhen(condition.when);
  return base;
}

function canonWhen(when: EventWhen) {
  const out: Record<string, unknown> = {};
  if (when.dimension) out.dimension = when.dimension;
  if (when.biome?.length) out.biome = [...when.biome];
  if (when.height && (when.height.min !== undefined || when.height.max !== undefined)) {
    out.height = { ...(when.height.min !== undefined ? { min: when.height.min } : {}), ...(when.height.max !== undefined ? { max: when.height.max } : {}) };
  }
  if (when.area) out.area = { dimensionId: when.area.dimensionId, min: [...when.area.min], max: [...when.area.max] };
  if (when.time) out.time = when.time;
  if (when.held) out.held = { ...when.held };
  if (when.onBlock) out.onBlock = { ...when.onBlock };
  return out;
}

function canonLeafReward(reward: LeafReward): Record<string, unknown> {
  if (reward.type === "bundle") return { ...reward };
  const rarity = reward.rarity ? { rarity: reward.rarity } : {};
  if (reward.type === "item") {
    return { type: reward.type, itemId: reward.itemId, count: reward.count, ...(reward.textKey ? { textKey: reward.textKey } : {}), ...rarity };
  }
  if (reward.type === "xp") {
    return { type: reward.type, amount: reward.amount, unit: reward.unit, ...(reward.textKey ? { textKey: reward.textKey } : {}), ...rarity };
  }
  if (reward.type === "scoreboard") {
    return { type: reward.type, objective: reward.objective, amount: reward.amount,
      ...(reward.textKey ? { textKey: reward.textKey } : {}), ...(reward.icon ? { icon: reward.icon } : {}), ...rarity };
  }
  if (reward.type === "command") {
    return {
      type: reward.type,
      command: normalizeCommand(reward.command),
      textKey: reward.textKey,
      ...(reward.icon ? { icon: reward.icon } : {}),
      ...rarity,
    };
  }
  return {
    type: reward.type,
    table: normalizeLootTable(reward.table),
    ...(reward.textKey ? { textKey: reward.textKey } : {}),
    ...(reward.icon ? { icon: reward.icon } : {}),
    ...rarity,
  };
}

function canonReward(reward: Reward): unknown {
  if (reward.type === "random") {
    return {
      id: reward.id,
      type: reward.type,
      pool: reward.pool.map(entry => ({ reward: canonLeafReward(entry.reward), weight: entry.weight })),
      ...(reward.animation === false ? { animation: false } : {}),
      ...(reward.textKey ? { textKey: reward.textKey } : {}),
      ...(reward.icon ? { icon: reward.icon } : {}),
    };
  }
  if (reward.type === "choice") {
    return {
      id: reward.id,
      type: reward.type,
      options: reward.options.map(canonLeafReward),
      ...(reward.textKey ? { textKey: reward.textKey } : {}),
      ...(reward.icon ? { icon: reward.icon } : {}),
    };
  }
  return { id: reward.id, ...canonLeafReward(reward) };
}
