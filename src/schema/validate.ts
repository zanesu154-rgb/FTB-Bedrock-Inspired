import { itemFamily } from "../skin/itemFamilies";
import { deadlockPath } from "./dependencies";
import { questKeyBudget } from "./propertyKeys";
export { teamPropertyKey, soloPropertyKey } from "./propertyKeys";
import { STROKE, type EdgeWidth } from "../export/raster";
import { isConditionTextKey } from "./conditionText";
import type { ItemNames } from "../editor/mainPack";
import { DESCRIPTION_LIMIT, DETAIL_LIMIT, DETAIL_SLOTS, detailName } from "../export/detailUi";
import { MAX_SEQUENCE_FRAMES } from "../export/iconSequence";
import { sidebarLabel } from "../export/sidebarText";
import { projectBook, canvasViewport, pageInset, canvasOverflows, visibleCanvasGuide, type BookTarget } from "../editor/canvasFit";
import { CONTAINER_SLOTS, MODAL_SLOTS, QUEST_STATES } from "../export/contract";
import { resolveFrame, type SkinId } from "../skin/frames";
import { pageEdges, samePageDepEdges } from "./edges";
import { inPageSafeArea } from "../editor/safeArea";
import { boxesOverlap, pageContentBounds } from "../editor/geometry";
import { BUTTON_WARN, EDGE_BUDGET, NODE_BUDGET } from "./limits";
import { backgroundFileError, backgroundTotalError } from "../export/background";
import { bountyBoardSchema, isCommandText, isConfigId, isFamilyId, isItemRewardCount, isLangKey, isLootTablePath, isObjectiveText, isResourceId, isTagText, MAX_COOLDOWN_SEC, questShape, type BackgroundConfig, type QuestConfig } from "./quest";
import { samePlaceholders, type LangPack } from "./lang";
import { boardSlots, BOUNTY_DETAIL_LIMIT, BOUNTY_METADATA_SLOTS, BOUNTY_SLOT_LIMIT, bountyQuest } from "./bounty";

export type Issue = {
  severity: "error" | "warning";
  code: string;
  message: string;
  loc?: {
    campaignId?: string;
    chapterId?: string;
    pageId?: string;
    questId?: string;
    edgeIndex?: number;
    field?: string;
  };
};

export type SkinView = {
  id: SkinId;
  icons: ReadonlySet<string>;
  vanilla: ReadonlySet<string>;
};

export type ValidateContext = {
  lang: LangPack;
  itemNames?: ItemNames;
  bookTarget?: BookTarget;
  edgeWidth?: EdgeWidth;
  skin: SkinView;
  progressModeLocked?: boolean;
  lockedModes?: Record<string, "solo" | "team">;
  iconSequenceCounts?: ReadonlyMap<string, number>;
  backgrounds?: ReadonlyMap<string, Uint8Array>;
  /** Release clock frames used by when.time. Missing entries fail export when a condition needs them. */
  timeIcons?: { day?: boolean; night?: boolean };
};

function dupes(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) out.push(id);
    seen.add(id);
  }
  return out;
}

export function validate(config: QuestConfig, ctx: ValidateContext): Issue[] {
  return validateProject(config, ctx);
}

function validateProject(config: QuestConfig, ctx: ValidateContext, bountyDetails = false): Issue[] {
  const issues: Issue[] = [];
  const push = (issue: Issue) => issues.push(issue);

  for (const id of dupes(config.campaigns.map((campaign) => campaign.id))) {
    push({ severity: "error", code: "id.duplicate", message: `系列 ID 重复：${id}` });
  }

  const book = projectBook(config.campaigns, ctx.bookTarget, ctx.skin.id);
  const canvas = canvasViewport(book, ctx.skin.id);
  // A manually forced zoom can crop a valid project; report that in the simulator.
  const overflows = canvasOverflows(book, book.chapterCount).filter(({ scale }) => scale === 1);
  if (overflows.length) push({ severity: "warning", code: "layout.canvasfit",
    message: `任务书画布（${book.width}×${book.height}）在最低 GUI 倍率下仍超出可用空间：` +
      overflows.map(({ width, height, scale, canvas }) =>
        `${width}×${height} / GUI ${scale}（${Math.floor(canvas.width)}×${Math.floor(canvas.height)}）`).join("、"),
  });
  for (const issue of backgroundIssues(config, ctx.backgrounds)) push(issue);
  for (const campaign of config.campaigns) {
    const loc = { campaignId: campaign.id };
    if (ctx.progressModeLocked && ctx.lockedModes && ctx.lockedModes[campaign.id] && ctx.lockedModes[campaign.id] !== campaign.progressMode) {
      push({
        severity: "error",
        code: "mode.frozen",
        message: `系列 ${campaign.id} 已导出，进度模式已锁定`,
        loc,
      });
    }
    if (!campaign.titleKey.startsWith(`tzgq.campaign.${campaign.id}.`)) {
      push({ severity: "error", code: "id.syntax", message: `系列标题键必须从 tzgq.campaign.${campaign.id}. 开始`, loc });
    }
    for (const id of dupes(campaign.chapters.map((chapter) => chapter.id))) {
      push({ severity: "error", code: "id.duplicate", message: `章节 ID 重复：${id}`, loc });
    }
    for (const id of dupes(campaign.quests.map((quest) => quest.id))) {
      push({ severity: "error", code: "id.duplicate", message: `任务 ID 重复：${id}`, loc });
    }
    const questById = new Map(campaign.quests.map((quest) => [quest.id, quest]));
    const cycle = deadlockPath(campaign);
    if (cycle) {
      const quest = campaign.quests.find(entry => cycle.includes(`q:${entry.id}`));
      const chapterId = cycle.find(id => id.startsWith("c:"))?.slice(2) ?? quest?.chapterId;
      push({ severity: "error", code: "dep.cycle", message: `依赖成环：${cycle.map(id => id.slice(2)).join(" → ")}`,
        loc: { ...loc, chapterId, questId: quest?.id, field: quest ? "deps" : "requires" } });
    }
    const ordered = [...campaign.chapters].sort((a, b) => a.order - b.order);
    const tied = dupes(ordered.map(chapter => String(chapter.order))).length > 0;

    // Chapter sidebar groups (docs/spec/chapter-sidebar.md §3).
    const groups = campaign.chapterGroups ?? [];
    const groupIds = new Set(groups.map(group => group.id));
    for (const id of dupes(groups.map(group => group.id))) {
      push({ severity: "error", code: "campaign.group.duplicate", message: `章节分组 ID 重复：${id}`, loc });
    }
    for (const group of groups) {
      if (!campaign.chapters.some(chapter => chapter.group === group.id)) {
        push({ severity: "warning", code: "campaign.group.empty", message: `章节分组「${ctx.lang?.zh_CN?.[group.titleKey] || group.id}」没有章节，游戏内不显示`, loc });
      }
    }
    if (campaign.chapters.length + groups.length > 99) {
      push({ severity: "error", code: "campaign.sidebar.too_many", message: "章节和分组合计不能超过 99 个", loc });
    }
    for (const chapter of campaign.chapters) {
      if (chapter.group && !groupIds.has(chapter.group)) {
        push({ severity: "error", code: "chapter.group.unknown", message: `章节所属分组不存在：${chapter.group}`, loc: { ...loc, chapterId: chapter.id, field: "group" } });
      }
      for (const [locale, strings] of Object.entries(ctx.lang ?? {})) {
        const name = strings[chapter.titleKey];
        if (name && sidebarLabel(name, chapter.group ? "member" : "chapter")[0] !== name.trim()) {
          push({ severity: "warning", code: "chapter.title.too_long", message: `章节名在游戏侧栏里放不下，会显示为「${sidebarLabel(name, chapter.group ? "member" : "chapter")[0]}」（${locale}）`,
            loc: { ...loc, chapterId: chapter.id, field: "titleKey" } });
          break;
        }
      }
    }
    for (const chapter of campaign.chapters) {
      const target = { ...loc, chapterId: chapter.id, field: "requires" };
      const requires = chapter.requires;
      if (requires && "previousChapter" in requires && (ordered[0] === chapter || tied)) {
        push({ severity: "error", code: "chapter.previous", message: "上一章要求必须有明确的前一章，章节排序不能重复", loc: target });
      }
      if (requires && "quests" in requires) {
        for (const id of new Set(requires.quests)) {
          const prerequisite = questById.get(id);
          if (!prerequisite || prerequisite.chapterId === chapter.id) {
            push({ severity: "error", code: "chapter.requires", message: `章节前置任务不存在或位于本章：${id}`, loc: target });
          }
        }
        if (!requires.quests.length) push({ severity: "error", code: "chapter.requires", message: "请选择至少一个章节前置任务", loc: target });
      }
      if (!requires && chapter.hiddenUntilUnlocked) push({ severity: "warning", code: "chapter.hidden", message: "始终解锁的章节不会隐藏", loc: target });

      for (const id of dupes(chapter.pages.map((page) => page.id))) {
        push({ severity: "error", code: "id.duplicate", message: `页面 ID 重复：${id}`, loc: { ...loc, chapterId: chapter.id } });
      }
      if (!chapter.titleKey.startsWith(`tzgq.campaign.${campaign.id}.`)) {
        push({ severity: "error", code: "id.syntax", message: `章节标题键不在系列前缀下`, loc: { ...loc, chapterId: chapter.id } });
      }
      considerIcon(chapter.icon, ctx.skin, { ...loc, chapterId: chapter.id }, push);
    }

    for (const quest of campaign.quests) {
      const qloc = { ...loc, chapterId: quest.chapterId, pageId: quest.pageId, questId: quest.id };
      const chapter = campaign.chapters.find((entry) => entry.id === quest.chapterId);
      const page = chapter?.pages.find((entry) => entry.id === quest.pageId);
      if (!chapter || !page) {
        push({ severity: "error", code: "node.orphan", message: `任务 ${quest.id} 没有对应的章节或页面`, loc: qloc });
      }
      if (!isConfigId(quest.id)) push({ severity: "error", code: "id.syntax", message: `任务 ID 非法：${quest.id}`, loc: { ...qloc, field: "id" } });
      const idLength = campaign.id.length + quest.id.length;
      const idBudget = questKeyBudget(campaign.progressMode);
      if (idLength > idBudget) {
        push({
          severity: "error",
          code: "id.keylength",
          message: `系列 ID + 任务 ID 共 ${idLength} 字符，最多 ${idBudget} 字符`,
          loc: { ...qloc, field: "id" },
        });
      }
      for (const dep of quest.deps) {
        if (dep === quest.id) push({ severity: "error", code: "dep.self", message: `任务 ${quest.id} 依赖自己`, loc: { ...qloc, field: "deps" } });
        else if (!questById.has(dep)) push({ severity: "error", code: "dep.missing", message: `依赖不存在：${dep}`, loc: { ...qloc, field: "deps" } });
      }
      if (quest.depMode === "count" && (!Number.isSafeInteger(quest.depCount) || quest.depCount! < 1 ||
          quest.depCount! > new Set(quest.deps).size)) {
        push({ severity: "error", code: "dep.count", message: `前置数量必须介于 1 和 ${new Set(quest.deps).size} 之间`,
          loc: { ...qloc, field: "depCount" } });
      }
      if (quest.conditions.length > DETAIL_LIMIT || quest.rewards.length > DETAIL_LIMIT) {
        push({ severity: "error", code: "detail.limit", message: `任务 ${quest.id} 的条件和奖励各最多 ${DETAIL_LIMIT} 项`, loc: qloc });
      }
      for (const [locale, strings] of Object.entries(ctx.lang)) {
        if ([...(strings[quest.descriptionKey] ?? "")].length > DESCRIPTION_LIMIT) {
          push({ severity: "error", code: "detail.description", message: `任务 ${quest.id} 的 ${locale} 描述超过 ${DESCRIPTION_LIMIT} 字符`, loc: { ...qloc, field: "description" } });
        }
      }
      for (const [collection, entries] of [["conditions", quest.conditions], ["rewards", quest.rewards]] as const) {
        for (const [index, entry] of entries.entries()) {
          const field = "itemId" in entry ? "itemId" : "blockId" in entry ? "blockId" : "entityId" in entry && entry.entityId ? "entityId" :
            "biomeId" in entry ? "biomeId" : "dimensionId" in entry ? "dimensionId" : undefined;
          const target = field ? (entry as Record<string, unknown>)[field] : undefined;
          if (typeof target === "string" && target && !entry.textKey && !detailName(target, entry.type, ctx.itemNames)) {
            push({ severity: "warning", code: "detail.name", message: `任务 ${quest.id} 缺少 ${target} 的名称映射，详情将显示 ID`,
              loc: { ...qloc, field: `${collection}.${index}.${field}` } });
          }
        }
      }
      if (quest.conditions.length === 0) {
        push({ severity: "error", code: "condition.empty", message: `任务 ${quest.id} 没有条件`, loc: { ...qloc, field: "conditions" } });
      }
      for (const id of dupes(quest.conditions.map((condition) => condition.id))) {
        push({ severity: "error", code: "id.duplicate", message: `条件 ID 重复：${id}`, loc: qloc });
      }
      for (const id of dupes(quest.rewards.map((reward) => reward.id))) {
        push({ severity: "error", code: "id.duplicate", message: `奖励 ID 重复：${id}`, loc: qloc });
      }
      for (const [index, condition] of quest.conditions.entries()) {
        const at = (field: string) => ({ ...qloc, field: `conditions.${index}.${field}` });
        if (!knownCondition(condition.type)) {
          push({ severity: "error", code: "type.unknown", message: `未知条件类型：${condition.type}`, loc: qloc });
        }
        if ("count" in condition && !isPositiveInt(condition.count)) {
          push({ severity: "error", code: "count.invalid", message: `条件 ${condition.id} 的数量必须是有限正整数`, loc: at("count") });
        }
        if (condition.type === "kill") {
          const hasEntity = condition.entityId !== undefined;
          const hasFamily = condition.family !== undefined;
          if (hasEntity === hasFamily) {
            push({
              severity: "error",
              code: "kill.target",
              message: hasEntity ? "击杀条件不能同时填写实体 ID 和家族" : "击杀条件必须填写实体 ID 或家族之一",
              loc: at(hasEntity ? "family" : "entityId"),
            });
          }
          if (hasFamily && !isFamilyId(condition.family!)) {
            push({ severity: "error", code: "id.syntax", message: `实体家族名非法：${condition.family}`, loc: at("family") });
          }
        }
        const conditionId = condition.id;
        if ("when" in condition && condition.when) {
          const allowed = condition.type === "kill" || condition.type === "break_block" || condition.type === "place_block"
            || condition.type === "use_item" || condition.type === "interact_entity";
          if (!allowed) {
            push({ severity: "error", code: "when.unsupported", message: `条件 ${conditionId} 不能设置发生条件`, loc: at("when") });
          } else {
            const when = condition.when;
            if (when.biome && !when.biome.length) {
              push({ severity: "error", code: "when.biome", message: `条件 ${condition.id} 的群系至少填写一项`, loc: at("when") });
            }
            if (when.biome && when.biome.length > 8) {
              push({ severity: "error", code: "when.biome", message: `条件 ${condition.id} 的群系最多 8 项`, loc: at("when") });
            }
            if (when.biome && new Set(when.biome).size !== when.biome.length) {
              push({ severity: "error", code: "when.biome", message: `条件 ${condition.id} 的群系不能重复`, loc: at("when") });
            }
            if (when.height && when.height.min === undefined && when.height.max === undefined) {
              push({ severity: "error", code: "when.height", message: `条件 ${condition.id} 的高度至少填写最低或最高`, loc: at("when") });
            }
            if (when.height?.min !== undefined && when.height.max !== undefined && when.height.min > when.height.max) {
              push({ severity: "error", code: "when.height", message: `条件 ${condition.id} 的高度要求 min ≤ max`, loc: at("when") });
            }
            if (when.area) {
              for (let axis = 0; axis < 3; axis++) {
                if (when.area.min[axis] > when.area.max[axis]) {
                  push({ severity: "error", code: "area.bounds", message: "区域坐标要求每个轴都满足 min ≤ max", loc: at("when") });
                  break;
                }
              }
            }
            if (when.dimension && when.area && when.dimension !== when.area.dimensionId) {
              push({ severity: "error", code: "when.dimension", message: `条件 ${condition.id} 的维度必须与区域维度一致`, loc: at("when") });
            }
            if (when.time === "day" && ctx.timeIcons && !ctx.timeIcons.day) {
              push({ severity: "error", code: "when.art", message: "缺少白天闹钟图 editor-art/items/clock.png", loc: at("when") });
            }
            if (when.time === "night" && ctx.timeIcons && !ctx.timeIcons.night) {
              push({ severity: "error", code: "when.art", message: "缺少夜晚闹钟图 editor-art/items/clock_32.png", loc: at("when") });
            }
          }
        }
        if (condition.type === "reach_height") {
          if (typeof condition.y !== "number" || !Number.isFinite(condition.y)) {
            push({ severity: "error", code: "count.invalid", message: `条件 ${condition.id} 的高度坐标必须是有限数`, loc: at("y") });
          }
          if (condition.direction !== "above" && condition.direction !== "below") {
            push({ severity: "error", code: "count.invalid", message: `条件 ${condition.id} 的高度方向必须为 above 或 below`, loc: at("direction") });
          }
        }
        if (condition.type === "reach_area") {
          const validVec = (v: unknown): v is [number, number, number] =>
            Array.isArray(v) && v.length === 3 && v.every(n => typeof n === "number" && Number.isFinite(n));
          if (!validVec(condition.min)) {
            push({ severity: "error", code: "count.invalid", message: `条件 ${condition.id} 的最小坐标必须是 3 个有限数`, loc: at("min") });
          }
          if (!validVec(condition.max)) {
            push({ severity: "error", code: "count.invalid", message: `条件 ${condition.id} 的最大坐标必须是 3 个有限数`, loc: at("max") });
          }
          if (validVec(condition.min) && validVec(condition.max)) {
            for (let axis = 0; axis < 3; axis++) {
              if (condition.min[axis] > condition.max[axis]) {
                push({ severity: "error", code: "area.bounds", message: `区域坐标要求每个轴都满足 min ≤ max`, loc: at("max") });
                break;
              }
            }
          }
        }
        if (condition.type === "has_tag" && (typeof condition.tag !== "string" || !isTagText(condition.tag))) {
          push({ severity: "error", code: "id.syntax", message: `标签非法：不能为空、不能含控制字符且不超过 64 字符`, loc: at("tag") });
        }
        if (condition.type === "scoreboard") {
          if (typeof condition.objective !== "string" || !isObjectiveText(condition.objective)) {
            push({ severity: "error", code: "id.syntax", message: `计分板目标非法：不能为空、不能含控制字符且不超过 32 字符`, loc: at("objective") });
          }
          if (typeof condition.min !== "number" || !Number.isSafeInteger(condition.min)) {
            push({ severity: "error", code: "count.invalid", message: `条件 ${condition.id} 的最低分数必须是安全整数`, loc: at("min") });
          }
        }
        if (condition.type === "script_event" && (typeof condition.eventId !== "string" || !isResourceId(condition.eventId))) {
          push({ severity: "error", code: "id.syntax", message: `事件 ID 非法：${condition.eventId}`, loc: at("eventId") });
        }
        for (const field of ["itemId", "blockId", "entityId", "dimensionId", "biomeId"] as const) {
          if (field in condition) {
            const value = (condition as Record<string, unknown>)[field];
            if (typeof value === "string" && !/^[a-z0-9_]+:[a-z0-9_./]+$/.test(value)) {
              push({ severity: "error", code: "id.syntax", message: `资源 ID 非法：${value}`, loc: at(field) });
            }
          }
        }
        for (const field of ["itemIds", "blockIds", "entityIds"] as const) {
          const list = (condition as Record<string, unknown>)[field];
          if (list === undefined) continue;
          if (!Array.isArray(list) || list.length === 0 || list.length > 32) {
            push({ severity: "error", code: "anyof.size", message: `条件 ${condition.id} 的备选目标需为 1～32 项`, loc: at(field) });
            continue;
          }
          for (const value of list) {
            if (typeof value !== "string" || !/^[a-z0-9_]+:[a-z0-9_./]+$/.test(value)) {
              push({ severity: "error", code: "id.syntax", message: `资源 ID 非法：${String(value)}`, loc: at(field) });
            }
          }
        }
        if ("itemTag" in condition && condition.itemTag !== undefined && !/^[a-z0-9_]+:[a-z0-9_./]+$/.test(condition.itemTag)) {
          push({ severity: "error", code: "id.syntax", message: `物品标签非法：${condition.itemTag}`, loc: at("itemTag") });
        }
        if ("group" in condition && condition.group !== undefined && !itemFamily(condition.group)) {
          push({ severity: "warning", code: "anyof.group", message: `条件 ${condition.id} 引用了未知的同源家族：${condition.group}`, loc: at("group") });
        }
        if (condition.type === "kill" && condition.family !== undefined && condition.entityIds?.length) {
          push({ severity: "error", code: "kill.target", message: "按家族击杀时不能再填写备选实体", loc: at("entityIds") });
        }
        if (condition.textKey && (!isLangKey(condition.textKey) ||
            (isConditionTextKey(condition.textKey) && !condition.textKey.startsWith(`tzgq.campaign.${campaign.id}.`)))) {
          push({ severity: "error", code: "id.syntax", message: `条件文案键非法`, loc: at("textKey") });
        }
      }
      const validateLeafReward = (leaf: Record<string, unknown>, baseField: string, label: string) => {
        const atLeaf = (field: string) => ({ ...qloc, field: `${baseField}.${field}` });
        const type = leaf.type;
        if (type === "item") {
          if (typeof leaf.itemId !== "string" || !isResourceId(leaf.itemId)) {
            push({ severity: "error", code: "id.syntax", message: `资源 ID 非法：${String(leaf.itemId ?? "")}`, loc: atLeaf("itemId") });
          }
          if (!isItemRewardCount(leaf.count)) push({ severity: "error", code: "count.invalid", message: `奖励 ${label} 的数量必须是正整数或从小到大的区间（如 2-6）`, loc: atLeaf("count") });
        } else if (type === "xp") {
          if (leaf.unit !== "points" && leaf.unit !== "levels") {
            push({ severity: "error", code: "count.invalid", message: `经验单位非法`, loc: atLeaf("unit") });
          }
          if (!isPositiveInt(leaf.amount)) push({ severity: "error", code: "count.invalid", message: `奖励 ${label} 的数量必须是有限正整数`, loc: atLeaf("amount") });
        } else if (type === "command") {
          if (typeof leaf.command !== "string" || !isCommandText(leaf.command)) {
            push({ severity: "error", code: "reward.command", message: `命令奖励不能为空、不能含控制字符且不超过 512 字符`, loc: atLeaf("command") });
          }
          if (typeof leaf.textKey !== "string" || !isLangKey(leaf.textKey)) {
            push({ severity: "error", code: "id.syntax", message: `命令奖励必须填写合法的显示文字键`, loc: atLeaf("textKey") });
          }
          if (typeof leaf.icon === "string" && leaf.icon) considerIcon(leaf.icon, ctx.skin, atLeaf("icon"), push);
          push({ severity: "warning", code: "reward.command", message: `任务 ${quest.id} 包含命令奖励，将以领取玩家身份执行，请确认命令安全`, loc: atLeaf("command") });
        } else if (type === "loot_table") {
          if (typeof leaf.table !== "string" || !isLootTablePath(leaf.table)) {
            push({ severity: "error", code: "id.syntax", message: `战利品表路径非法：${String(leaf.table ?? "")}`, loc: atLeaf("table") });
          }
          if (typeof leaf.icon === "string" && leaf.icon) considerIcon(leaf.icon, ctx.skin, atLeaf("icon"), push);
        } else {
          push({ severity: "error", code: "type.unknown", message: `不允许的子奖励类型：${String(type)}`, loc: { ...qloc, field: baseField } });
        }
      };
      for (const [index, reward] of quest.rewards.entries()) {
        const base = `rewards.${index}`;
        const at = (field: string) => ({ ...qloc, field: `${base}.${field}` });
        if (reward.type === "random") {
          if (!Array.isArray(reward.pool) || reward.pool.length < 1 || reward.pool.length > 8) {
            push({ severity: "error", code: "reward.pool", message: `随机奖励池必须包含 1～8 项`, loc: at("pool") });
          } else {
            let totalWeight = 0;
            reward.pool.forEach((entry, j) => {
              if (!isPositiveInt(entry.weight)) {
                push({ severity: "error", code: "count.invalid", message: `随机池第 ${j + 1} 项权重必须是有限正整数`, loc: at(`pool.${j}.weight`) });
              } else {
                totalWeight += entry.weight;
                if (!Number.isSafeInteger(totalWeight)) {
                  push({ severity: "error", code: "count.invalid", message: `随机池权重总和超出安全整数范围`, loc: at("pool") });
                }
              }
              validateLeafReward(entry.reward as unknown as Record<string, unknown>, `${base}.pool.${j}.reward`, `${reward.id}[${j}]`);
            });
          }
          if (reward.icon) considerIcon(reward.icon, ctx.skin, at("icon"), push);
        } else if (reward.type === "choice") {
          if (!Array.isArray(reward.options) || reward.options.length < 2 || reward.options.length > 4) {
            push({ severity: "error", code: "reward.choice", message: `自选奖励必须包含 2～4 项`, loc: at("options") });
          } else {
            reward.options.forEach((entry, j) => {
              validateLeafReward(entry as unknown as Record<string, unknown>, `${base}.options.${j}`, `${reward.id}[${j}]`);
            });
          }
          if (reward.icon) considerIcon(reward.icon, ctx.skin, at("icon"), push);
        } else if (reward.type === "item" || reward.type === "xp" || reward.type === "command" || reward.type === "loot_table") {
          validateLeafReward(reward as unknown as Record<string, unknown>, base, reward.id);
        } else {
          push({ severity: "error", code: "type.unknown", message: `未知奖励类型：${(reward as { type: string }).type}`, loc: qloc });
        }
      }
      if (!Number.isInteger(quest.x) || !Number.isInteger(quest.y)) {
        push({ severity: "error", code: "layout.bounds", message: `任务 ${quest.id} 的坐标必须是整数`, loc: { ...qloc, field: Number.isInteger(quest.x) ? "y" : "x" } });
      } else if (page && !inPageSafeArea(quest, page)) {
        push({ severity: "error", code: "layout.margin", message: `任务 ${quest.id} 的底框超出页面 ${page.width}×${page.height} 的边界`, loc: qloc });
      }
      if (QUEST_STATES.some((state) => !resolveFrame(ctx.skin.id, questShape(quest), state))) {
        push({ severity: "error", code: "texture.unknown", message: `形状 ${questShape(quest)} 在当前皮肤里没有底框`, loc: qloc });
      }
      considerIcon(quest.icon, ctx.skin, { ...qloc, field: "icon" }, push);
      for (const icon of quest.iconIds ?? []) considerIcon(icon, ctx.skin, { ...qloc, field: "icon" }, push);
      for (const key of [quest.titleKey, quest.descriptionKey]) {
        if (!bountyDetails && !key.startsWith(`tzgq.campaign.${campaign.id}.`)) {
          push({ severity: "error", code: "id.syntax", message: `文案键 ${key} 不在系列前缀下`, loc: qloc });
        }
      }
      if (quest.repeatable !== undefined) {
        const sec = quest.repeatable.cooldownSec;
        if (!Number.isSafeInteger(sec) || sec < 1 || sec > MAX_COOLDOWN_SEC) {
          push({
            severity: "error",
            code: "repeatable.cooldown",
            message: `任务 ${quest.id} 的可重复冷却时间必须为 1～${MAX_COOLDOWN_SEC} 秒的整数`,
            loc: { ...qloc, field: "repeatable" },
          });
        }
      }
      if (quest.autoClaim && quest.rewards.length === 0) {
        push({
          severity: "warning",
          code: "autoclaim.empty",
          message: `任务 ${quest.id} 启用了自动领奖，但没有奖励（无效果）`,
          loc: { ...qloc, field: "autoClaim" },
        });
      }
    }

    for (const chapter of campaign.chapters) {
      for (const [pageIndex, page] of chapter.pages.entries()) {
        const ploc = { campaignId: campaign.id, chapterId: chapter.id, pageId: page.id };
        const onPage = campaign.quests.filter((quest) => quest.chapterId === chapter.id && quest.pageId === page.id);
        const edges = pageEdges(config, campaign.id, chapter.id, page.id);
        {
          const bounds = pageContentBounds(onPage, edges, ctx.edgeWidth ?? STROKE);
          const guide = visibleCanvasGuide(book.target, ctx.skin.id, page);
          if (bounds) {
            const inset = pageInset(canvas, page);
            const excess = bounds.right + inset.x - canvas.width;
            if (book.target.kind === "phone" && excess > 0) {
              push({ severity: "error", code: "layout.phoneWidth",
                message: `页面 ${chapter.id}/${page.id} 的内容宽度为 ${bounds.right - bounds.left} GUI 单位，右边界超出手机画布宽度 ${excess} GUI 单位`,
                loc: { ...ploc, field: "width" },
              });
            }
            if (book.target.kind !== "desktop") {
              const outside = [["左", -bounds.left - inset.x], ["上", -bounds.top - inset.y]] as const;
              const labels = outside.filter(([, amount]) => amount > 0).map(([side, amount]) => `${side}侧 ${amount}`);
              if (labels.length) push({ severity: "warning", code: "layout.target",
                message: `页面 ${chapter.id}/${page.id} 的内容超出 ${canvas.width}×${canvas.height} 目标画布（${labels.join("、")} GUI 单位）`,
                loc: ploc,
              });
            }
            const past = [["右", bounds.right - (guide.x + guide.width)], ["下", bounds.bottom - (guide.y + guide.height)]] as const;
            const pastLabels = past.filter(([, amount]) => amount > 0).map(([side, amount]) => `${side}侧 ${Math.ceil(amount)}`);
            if (pastLabels.length && book.target.kind !== "phone") push({ severity: "warning", code: "layout.canvas",
              message: `页面 ${chapter.id}/${page.id} 的内容超出可见画布 ${guide.width}×${guide.height}（${pastLabels.join("、")} GUI 单位）`,
              loc: ploc,
            });
          }
        }
        for (let i = 0; i < onPage.length; i++) {
          for (let j = i + 1; j < onPage.length; j++) {
            if (boxesOverlap(onPage[i], onPage[j])) {
              push({ severity: "error", code: "layout.overlap", message: `${onPage[i].id} 与 ${onPage[j].id} 重叠`, loc: { ...ploc, questId: onPage[i].id } });
            }
          }
        }
        if (onPage.length > NODE_BUDGET) {
          push({ severity: "warning", code: "budget.nodes", message: `页面 ${page.id} 有 ${onPage.length} 个节点，超过 ${NODE_BUDGET}，建议拆页`, loc: ploc });
        }
        if (edges.length > EDGE_BUDGET) {
          push({ severity: "warning", code: "budget.edges", message: `页面 ${page.id} 有 ${edges.length} 条边，超过 ${EDGE_BUDGET}，建议拆页`, loc: ploc });
        }
        const chrome = 4 + (pageIndex > 0 ? 1 : 0) + (pageIndex < chapter.pages.length - 1 ? 1 : 0);
        const actionSlots = campaign.chapters.length + onPage.length + chrome;
        const slotCount = 1 + actionSlots + edges.length + DETAIL_SLOTS + MODAL_SLOTS + (config.bounty ? BOUNTY_METADATA_SLOTS : 0);
        if (slotCount > CONTAINER_SLOTS) {
          push({ severity: "error", code: "budget.slots", message: `章节 ${chapter.id} 的页面 ${page.id}（含详情和弹窗）需要 ${slotCount} 个容器槽，超过 500 个槽位上限`, loc: ploc });
        }
        if (actionSlots > BUTTON_WARN) {
          push({ severity: "warning", code: "budget.buttons", message: `页面 ${page.id} 的表单按钮较多，需在目标客户端确认上限`, loc: ploc });
        }
        const seen = new Set<string>();
        edges.forEach((edge, index) => {
          const eloc = { ...ploc, edgeIndex: index };
          const key = `${edge.from}->${edge.to}`;
          if (edge.from === edge.to) push({ severity: "error", code: "edge.illegal", message: `连线自环`, loc: eloc });
          if (seen.has(key)) push({ severity: "error", code: "edge.illegal", message: `重复连线 ${key}`, loc: eloc });
          seen.add(key);
          const from = onPage.find((quest) => quest.id === edge.from);
          const to = onPage.find((quest) => quest.id === edge.to);
          if (!from || !to) push({ severity: "error", code: "edge.illegal", message: `连线 ${key} 的端点不在本页`, loc: eloc });
          for (const point of edge.waypoints ?? []) {
            if (!Number.isInteger(point.x) || !Number.isInteger(point.y)) {
              push({ severity: "error", code: "edge.illegal", message: `拐点不是整数`, loc: eloc });
            } else if (point.x < 0 || point.y < 0 || point.x > page.width || point.y > page.height) {
              push({ severity: "warning", code: "layout.bounds", message: `拐点超出页面 ${page.width}×${page.height}`, loc: eloc });
            }
          }
        });
        if (page.edges) {
          const auto = samePageDepEdges(config, campaign.id, chapter.id, page.id);
          const left = edges.map((edge) => `${edge.from}->${edge.to}`).sort().join("|");
          const right = auto.map((edge) => `${edge.from}->${edge.to}`).sort().join("|");
          if (left !== right) {
            push({ severity: "warning", code: "edge.diverge", message: `页面 ${page.id} 的连线和同页依赖不一致`, loc: ploc });
          }
        }
      }
    }
  }

  const keys = referencedKeys(config);
  const descriptionKeys = new Set(config.campaigns.flatMap(campaign => campaign.quests.map(quest => quest.descriptionKey)));
  config.bounty?.pools.forEach(pool => pool.bounties.forEach(bounty => descriptionKeys.add(bounty.descriptionKey)));
  for (const key of keys) {
    if (!(key in ctx.lang.en_US) || ctx.lang.en_US[key] === "") {
      push({ severity: "error", code: "lang.missing", message: `en_US 缺少 ${key}` });
    } else if (key in ctx.lang.zh_CN && !samePlaceholders(ctx.lang.en_US[key], ctx.lang.zh_CN[key])) {
      push({ severity: "error", code: "lang.placeholder", message: `${key} 的中英文占位符不一致` });
    } else if (!(key in ctx.lang.zh_CN)) {
      push({ severity: "warning", code: "lang.optional", message: `zh_CN 缺少 ${key}` });
    }
  }
  // The bounty pass shares the language pack with the main quests. Only validate fields used here.
  for (const key of keys) {
    if (descriptionKeys.has(key)) continue;
    for (const [locale, strings] of Object.entries(ctx.lang)) {
      if (/[\r\n]/.test(strings[key] ?? "")) {
        push({ severity: "error", code: "lang.newline", message: `${locale} 文案 ${key} 不允许包含换行` });
      }
    }
  }
  if (ctx.iconSequenceCounts) {
    for (const [key, count] of ctx.iconSequenceCounts) {
      if (count > MAX_SEQUENCE_FRAMES) {
        push({
          severity: "warning",
          code: "icon.sequenceLimit",
          message: `图标序列 ${key} 共有 ${count} 帧，超过 ${MAX_SEQUENCE_FRAMES} 帧上限，导出时仅保留前 ${MAX_SEQUENCE_FRAMES} 帧`,
        });
      }
    }
  }
  if (config.bounty) {
    const board = config.bounty;
    const entries = board.pools.flatMap(pool => pool.bounties);
    const error = (code: string, message: string) => push({ severity: "error", code: `bounty.${code}`, message });
    const warn = (code: string, message: string) => push({ severity: "warning", code: `bounty.${code}`, message });
    const ids = new Set(config.campaigns.flatMap(campaign => campaign.quests.map(quest => quest.id)));
    const chapters = new Set(config.campaigns.flatMap(campaign => campaign.chapters.map(chapter => chapter.id)));
    const parsed = bountyBoardSchema.safeParse(board);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) error("schema", `${issue.path.join(".") || "bounty"} · ${issue.message}`);
    }
    if (board.maxActive > board.slots) error("active", "悬赏接取上限不能大于初始槽位数");
    if (boardSlots(board) > BOUNTY_SLOT_LIMIT) error("slots", "解锁后的悬赏槽位不能超过 8");
    if (entries.length > BOUNTY_DETAIL_LIMIT) error("limit", "悬赏总数不能超过 64");
    if (!board.pools.length) error("pools", "至少需要一个悬赏池");
    for (const id of dupes(board.pools.map(pool => pool.id))) error("pool_id", `悬赏池 ID 重复：${id}`);
    for (const id of dupes(entries.map(entry => entry.id))) error("id", `悬赏 ID 重复：${id}`);
    if (board.unlock && ("questId" in board.unlock ? !ids.has(board.unlock.questId) : !chapters.has(board.unlock.chapterId))) {
      error("unlock", "悬赏榜的解锁目标不存在");
    }
    for (const pool of board.pools) {
      if (pool.requires?.questId && !ids.has(pool.requires.questId)) error("pool_unlock", `悬赏池 ${pool.id} 的解锁任务不存在`);
      if (pool.bounties.length < board.slots) warn("pool_size", `悬赏池 ${pool.id} 的悬赏少于初始槽位数`);
    }
    if (board.pools.length && !board.pools.some(pool => !pool.requires?.questId && !pool.requires?.reputation)) {
      warn("pool_initial", "开局没有可用的悬赏池");
    }
    const cost = board.reroll?.cost;
    if (cost && ("count" in cost ? cost.count : cost.amount) === 0) warn("reroll_cost", "悬赏洗牌花费为 0");
    if (board.reputation?.unlocks.length && !entries.some(entry => entry.reputation > 0)) {
      warn("reputation", "悬赏有声望解锁阈值，但没有悬赏提供声望");
    }
    considerIcon(board.icon, ctx.skin, { field: "bounty.icon" }, push);
    // Validate shared condition, reward, language and icon rules with the normal quest path.
    const questIssues = validateProject({
      schemaVersion: 2, campaigns: [{
        id: "bounty", titleKey: board.titleKey, progressMode: "solo",
        chapters: [{ id: "bounty", titleKey: board.titleKey, icon: board.icon, order: 1,
          pages: [{ id: "bounty", width: 512, height: 512 }] }],
        quests: entries.map((entry, i) => ({ ...bountyQuest(entry), x: 32 + i % 8 * 57, y: 32 + Math.floor(i / 8) * 57 })),
      }],
    }, { ...ctx, bookTarget: { kind: "desktop" }, progressModeLocked: false }, true);
    for (const issue of questIssues) {
      if (issue.loc?.questId || issue.code.startsWith("lang.")) push({ ...issue, code: `bounty.${issue.code}` });
    }
  }
  return issues;
}

function isPositiveInt(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function knownCondition(type: string): boolean {
  return [
    "collect", "kill", "break_block", "place_block", "interact_entity", "use_item",
    "reach_dimension", "reach_biome", "reach_height", "reach_area", "has_tag", "scoreboard", "script_event", "checkmark",
  ].includes(type);
}

function considerIcon(
  icon: string,
  skin: SkinView,
  loc: Issue["loc"],
  push: (issue: Issue) => void,
) {
  if (icon.includes(":")) {
    if (!skin.vanilla.has(icon) && !skin.icons.has(icon)) {
      push({ severity: "warning", code: "texture.vanilla", message: `原版 ID ${icon} 不在图标表中，请改为上传贴图`, loc });
    }
    return;
  }
  if (!skin.icons.has(icon)) {
    push({ severity: "error", code: "texture.unknown", message: `${loc?.questId ? `任务 ${loc.questId}` : `章节 ${loc?.chapterId}`} 的图标 ${icon} 缺少素材`, loc });
  }
}

function referencedKeys(config: QuestConfig): string[] {
  const keys: string[] = [];
  for (const campaign of config.campaigns) {
    keys.push(campaign.titleKey);
    for (const chapter of campaign.chapters) keys.push(chapter.titleKey);
    for (const group of campaign.chapterGroups ?? []) keys.push(group.titleKey);
    for (const quest of campaign.quests) {
      keys.push(quest.titleKey, quest.descriptionKey);
      for (const condition of quest.conditions) if (condition.textKey && !isConditionTextKey(condition.textKey)) keys.push(condition.textKey);
      for (const reward of quest.rewards) {
        if (reward.textKey) keys.push(reward.textKey);
        if (reward.type === "random") {
          for (const entry of reward.pool) if (entry.reward.textKey) keys.push(entry.reward.textKey);
        } else if (reward.type === "choice") {
          for (const option of reward.options) if (option.textKey) keys.push(option.textKey);
        }
      }
    }
  }
  return [...new Set(keys)];
}

function backgroundIssues(config: QuestConfig, files: ReadonlyMap<string, Uint8Array> | undefined): Issue[] {
  const issues: Issue[] = [];
  const counted = new Map<string, number>();
  const check = (background: BackgroundConfig, loc: Issue["loc"], label: string) => {
    const bytes = files?.get(background.assetId);
    if (!bytes) {
      issues.push({ severity: "error", code: "background.missing", message: `${label}的背景图 ${background.assetId} 缺少素材`, loc });
      return;
    }
    const problem = backgroundFileError(bytes);
    if (problem) issues.push({ severity: "error", code: "background.invalid", message: `${label}：${problem}`, loc });
    if (!counted.has(background.assetId)) counted.set(background.assetId, bytes.byteLength);
  };
  if (config.background) check(config.background, { field: "background" }, "书本");
  for (const campaign of config.campaigns) {
    for (const chapter of campaign.chapters) {
      if (chapter.background) {
        check(chapter.background, { campaignId: campaign.id, chapterId: chapter.id, field: "background" }, `章节 ${chapter.id}`);
      }
      for (const page of chapter.pages) {
        if (!page.background) continue;
        check(page.background, { campaignId: campaign.id, chapterId: chapter.id, field: "background" }, `页面 ${page.id}`);
      }
    }
  }
  const total = [...counted.values()].reduce((sum, size) => sum + size, 0);
  const totalError = backgroundTotalError(total);
  if (totalError) {
    issues.push({
      severity: "error", code: "background.total",
      message: totalError,
      loc: { field: "background" },
    });
  }
  return issues;
}

export function exportGate(issues: Issue[], confirmOverLimit: boolean): { ok: boolean; reason?: string; ignored: number; overLimit: Issue[] } {
  const errors = issues.filter((issue) => issue.severity === "error");
  const overLimit = issues.filter((issue) => issue.code === "budget.nodes" || issue.code === "budget.edges");
  const ignored = issues.filter((issue) => issue.severity === "warning").length;
  if (errors.length) return { ok: false, reason: "error", ignored, overLimit };
  if (overLimit.length && !confirmOverLimit) return { ok: false, reason: "confirm", ignored, overLimit };
  return { ok: true, ignored, overLimit };
}
