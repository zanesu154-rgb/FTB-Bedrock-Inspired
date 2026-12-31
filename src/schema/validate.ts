import type { QuestToast } from "../skin/toast";
import { revealIds, separateReveal } from "./reveal";
import { bookItemSchema, bookMaterials, knownBookItem } from "./bookItem";
import { isAnyOf } from "./anyOf";
import { MAX_POOL_WEIGHT } from "./numeric";
import { addonLabels, chapterRequirements, packKey, requiresAllAddons, type ChapterRequirements } from "../export/chapterRequirements";
import { resourceReferences } from "../editor/packReferences";
import { challengeSize, soundBudget, soundLimit, soundRef, soundReferences } from "./sounds";
import { message } from "../i18n/messages";
import { guideIssues } from "../guide/issues";
import { multilineKeys, resolveProjectText, translationGaps } from "./projectText";
import { projectLabels, type SiteLocale } from "../i18n/registry";
import { itemFamily } from "../skin/itemFamilies";
import { deadlockPath } from "./dependencies";
import { EXCLUSIVE_LIMIT, exclusiveConflict, exclusiveGroups, requiredQuests } from "./exclusive";
import { questKeyBudget } from "./propertyKeys";
export { teamPropertyKey, soloPropertyKey } from "./propertyKeys";
import { STROKE, type EdgeWidth } from "../export/raster";
import { isConditionTextKey } from "./conditionText";
import type { ImportedResources, ItemNames, PackReference } from "../editor/mainPack";
import { descriptionLinks } from "./questLinks";
import { linkedQuestIds, RELATED_LIMIT, RELATED_SLOTS } from "./related";
import { DESCRIPTION_LIMIT, DETAIL_LIMIT, DETAIL_SLOTS, detailName, detailSlotCount } from "../export/detailUi";
import { MAX_SEQUENCE_FRAMES } from "../export/iconSequence";
import { namedPageKey } from "../export/pageTitles";
import { JOURNAL_FLOW } from "../export/journal";
import { sidebarLabel } from "../export/sidebarText";
import { FONT_FALLBACK_MARKS } from "../export/fontSafe";
import { canvasBlock } from "../skin/backdrop";
import { cardBoard, cardLayout } from "../export/bountyCards";
import { signBoard, signLayout } from "../export/bountySigns";
import { textWidth } from "../export/tooltipText";
import { bookSize, projectBook, canvasViewport, pageInset, canvasOverflows, fullGuides, visibleCanvasGuide, type BookTarget } from "../editor/canvasFit";
import { CONTAINER_SLOTS, QUEST_STATES } from "../export/contract";
import { resolveFrame, type SkinId } from "../skin/frames";
import { edgeHidden, visibleEdges, pageEdges, samePageDepEdges } from "./edges";
import { ENCHANTS, enchantConflict, enchantFits, enchantKey } from "./enchant";
import { conditionTargets } from "./anyOf";
import { ENERGY_RADIUS, hasEnergyPack, MAX_ENERGY, tankProblem, targetsFor } from "./energy";
import { isAt, linkedNode, pageNodes } from "./links";
import { inPageSafeArea } from "../editor/safeArea";
import { boxesOverlap, CANVAS_Y, pageContentBounds } from "../editor/geometry";
import { BUTTON_WARN, EDGE_BUDGET, NODE_BUDGET } from "./limits";
import { containerSlots, sidebarEntries } from "../export/layout";
import { resolveBackground, backgroundReferences, canonicalBytes, backgroundFileError, backgroundTotalError } from "../export/background";
import { toolWarnings } from "./useOnBlock";
import { supportsHeld, usesStructures, bountyBoardSchema, isCommandText, isConfigId, isFamilyId, isItemRewardCount, isLangKey, isLootTablePath, isObjectiveText, isResourceId, isTagText, MAX_COOLDOWN_SEC, questShape, type BackgroundConfig, type Quest, type QuestConfig, type Recipe } from "./quest";
import { samePlaceholders, type LangPack } from "./lang";
import { contentBox, STATION_INPUT_LIMIT, STATION_LIMIT, STATION_OUTPUT_LIMIT, STATION_PART_LIMIT, STATION_SIZE, STATION_TANK_LIMIT, recipeImages, recipeOwners, stationImages } from "./station";
import { onlyCommon } from "../export/worldStructure";
import { allStructures, blockSlotCount, PICTURE_LIMIT, pictureCount, structureRoom, structureTextKeys, usedBlocks } from "./questStructures";
import { cellsFit, STRUCTURE_LIMITS } from "./structureShape";
import { structureView } from "../guide/structure";
import { missingCells, RECIPE_CELL_LIMIT, RECIPE_LIMIT, RECIPE_WAY_LIMIT, recipeCells, recipeTextKeys, recipeWays, withoutRecipes } from "./recipe";
import { requiredMainPacks, usedImportedResources } from "../export/importedIcons";
import { bountyArtConfig, boardSlots, BOARD_LIMIT, BOUNTY_DETAIL_LIMIT, BOUNTY_SLOT_LIMIT, bountyQuest } from "./bounty";

export type Issue = {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  loc?: {
    campaignId?: string;
    chapterId?: string;
    pageId?: string;
    questId?: string;
    /** The bounty board the issue is on. */
    boardId?: string;
    edgeIndex?: number;
    field?: string;
    /** Where in a guide the issue is. Nothing but the page of an entry has a number. */
    guide?: { kind: "home" | "category" | "entry"; id?: string; page?: number };
  };
};

export type SkinView = {
  id: SkinId;
  icons: ReadonlySet<string>;
  vanilla: ReadonlySet<string>;
};

export type ValidateContext = {
  // Missing artwork can be replaced after restore. Pack export stays strict.
  missingIconSeverity?: "warning" | "error";
  missingJournalAssets?: readonly string[];
  siteLocale?: SiteLocale;
  lang: LangPack;
  itemNames?: ItemNames;
  includeMainPackDependencies?: boolean;
  importedResources?: ImportedResources;
  requirements?: ChapterRequirements;
  removedResourceIds?: readonly string[];
  uploadedIconIds?: ReadonlySet<string>;
  bookTarget?: BookTarget;
  edgeWidth?: EdgeWidth;
  skin: SkinView;
  progressModeLocked?: boolean;
  lockedModes?: Record<string, "solo" | "team">;
  iconSequenceCounts?: ReadonlyMap<string, number>;
  soundFiles?: ReadonlyMap<string, Uint8Array>;
  backgrounds?: ReadonlyMap<string, Uint8Array>;
  /**
   * Release clock frames used by when.time. A download failure is one warning and still exports.
   * An error is only for a loaded index that does not list the clock.
   */
  timeIcons?: { day?: boolean; night?: boolean; dayKnownMissing?: boolean; nightKnownMissing?: boolean; downloadFailed?: boolean };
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

export function dependencyWarning(packs: PackReference[], site: SiteLocale) {
  const missing = packs.filter(pack => !pack.uuid || !pack.version);
  return missing.length ? message(site, "ui.addons.incomplete", {
    packs: missing.map(pack => pack.name).join(message(site, "validation.separator")),
  }) : undefined;
}

function translationIssues(config: QuestConfig, { lang, siteLocale = "zh_CN" }: Pick<ValidateContext, "lang" | "siteLocale">): Issue[] {
  return translationGaps(config, lang).map(({ locale, keys: missing }) => {
    const shown = missing.slice(0, 3).map(key => {
      const text = resolveProjectText(lang, siteLocale, key).value.replace(/§./g, "").replace(/\s+/g, " ").trim();
      return "“" + (text.length > 24 ? text.slice(0, 24) + "…" : text) + "”";
    });
    return { severity: "warning", code: "lang.optional", message: message(siteLocale, "validation.missingTranslation",
      { language: projectLabels[locale], count: missing.length, texts: shown.join(", ") + (missing.length > 3 ? " …" : "") }) };
  });
}

export function validate(config: QuestConfig, ctx: ValidateContext): Issue[] {
  if (config.guide) {
    const { guide } = config, site = ctx.siteLocale ?? "zh_CN";
    return [...guideIssues(guide, ctx.lang, site, config.stations), ...guide.entries.flatMap(entry => entry.pages.flatMap(({ parts }, page) => {
      const recipes = parts.flatMap(part => part.kind === "recipe" ? part.recipe : []);
      const id = resolveProjectText(ctx.lang, site, entry.titleKey).value || entry.id;
      return recipeIssues(config, ctx, recipes, id, "validation.guide.recipe.", () => ({ guide: { kind: "entry" as const, id: entry.id, page } }));
    })), ...stationIssues(config, ctx, site), ...backgroundIssues(config, ctx.backgrounds, site, false, false), ...translationIssues(config, ctx)];
  }
  const issues = validateProject(config, ctx);
  if (ctx.skin.id === "journal") {
    for (const campaign of config.campaigns) for (const chapter of campaign.chapters) for (const page of chapter.pages) {
      if (page.width > JOURNAL_FLOW.inner.width) issues.push({
        severity: "warning", code: "journal.page",
        message: message(ctx.siteLocale ?? "zh_CN", "validation.journalPageTooLarge", {
          p0: page.id, p1: page.width, p2: page.height, p3: JOURNAL_FLOW.inner.width,
        }),
        loc: { campaignId: campaign.id, chapterId: chapter.id, pageId: page.id },
      });
    }
  }
  if (ctx.skin.id === "journal" && ctx.missingJournalAssets?.length) {
    issues.push({ severity: "warning", code: "journal.missing",
      message: message(ctx.siteLocale, "validation.journalMissing", { files: ctx.missingJournalAssets.join(", ") }) });
  }
  if (usesStructures(config)) issues.push({ code: "structure.engine", severity: "info",
    message: message(ctx.siteLocale ?? "zh_CN", "ui.structure.engine") });
  const removed = new Set(ctx.removedResourceIds);
  let providerHint = !requiresAllAddons(config, ctx.includeMainPackDependencies);
  if (config.bookItem) {
    const site = ctx.siteLocale ?? "zh_CN";
    const parsed = bookItemSchema.safeParse(config.bookItem);
    const loc = { field: "bookItem" };
    if (!parsed.success) {
      issues.push({ code: "bookItem.invalid", severity: "error", loc, message: message(site, "ui.bookItem.invalidRecipe") });
    } else {
      const packs: PackReference[] = [];
      for (const id of new Set(bookMaterials(parsed.data).map(row => row.itemId))) {
        if (removed.has(id)) continue;
        const resource = ctx.importedResources?.[id];
        if (!knownBookItem(id, ctx.importedResources) && (ctx.importedResources || !ctx.itemNames?.[id])) {
          issues.push({ code: "bookItem.missing", severity: "error", loc,
            message: message(site, "ui.bookItem.missingItem", { id }) });
        } else if (resource) packs.push(...resource.packs);
      }
      if (providerHint && packs.length) issues.push({ code: "bookItem.addon", severity: "warning", loc,
        message: message(site, "ui.bookItem.addon", { name: addonLabels(packs).join(message(site, "validation.separator")) }) });
    }
  }
  if (providerHint) {
    const requirements = ctx.requirements ?? (ctx.importedResources && chapterRequirements(config, ctx.importedResources));
    if (requirements) issues.push(...addonHints(config, ctx, requirements));
  } else if (ctx.importedResources) {
    const used = usedImportedResources(withoutRecipes(bountyArtConfig(config)), ctx.importedResources, ctx.uploadedIconIds);
    const warning = dependencyWarning(requiredMainPacks(used.values()), ctx.siteLocale ?? "zh_CN");
    if (warning) issues.push({ code: "addons.incomplete", severity: "warning", message: warning });
  }
  for (const ref of resourceReferences(config, key => /^(biome|dimension):[^:]+:/.test(key) && !removed.has(key))) {
    if (ctx.itemNames?.[ref.key]) {
      if (providerHint) {
        issues.push({ code: "world.provider", severity: "info", loc: ref.loc,
          message: message(ctx.siteLocale ?? "zh_CN", "ui.world.required") });
        providerHint = false;
      }
      continue;
    }
    const type = ref.key.startsWith("biome:") ? "reach_biome" : "reach_dimension";
    if (!isResourceId(ref.id) || detailName(ref.id, type)) continue;
    issues.push({ code: ref.loc.field?.startsWith("bounty.") ? "bounty.world.unknown" : "world.unknown",
      severity: "info", loc: ref.loc, message: ref.id + " · " + message(ctx.siteLocale ?? "zh_CN", "ui.world.unknown") });
  }
  for (const ref of resourceReferences(config, removed, ctx.uploadedIconIds)) issues.push({
    code: ref.loc.field?.startsWith("bounty.") ? "bounty.pack.removed" : "pack.removed", severity: "error", loc: ref.loc,
    message: message(ctx.siteLocale ?? "zh_CN", "ui.packs.missingResource", { id: ref.id }),
  });
  return issues;
}

function addonHints(config: QuestConfig, ctx: ValidateContext, requirements: ChapterRequirements) {
  const issues: Issue[] = [];
  const site = ctx.siteLocale ?? "zh_CN";
  const policy = message(site, config.missingChapterPolicy === "blocked" ? "ui.addons.blocked" : "ui.addons.satisfied");
  const warned = new Set<string>();
  for (const campaign of config.campaigns) {
    if (!Object.hasOwn(requirements, campaign.id)) continue;
    const chapters = new Map(Object.entries(requirements[campaign.id]));
    for (const [chapterId, { packs, undetectable }] of chapters) {
      for (const index of undetectable) {
        const pack = packs[index];
        const key = packKey(pack);
        if (warned.has(key)) continue;
        warned.add(key);
        issues.push({ code: "addons.unknown", severity: "info", loc: { campaignId: campaign.id, chapterId },
          message: message(site, "ui.addons.unknown", { pack: pack.name }) });
      }
    }
    const locations = new Map(campaign.quests.map(q => [q.id, q.chapterId]));
    function extraPacks(chapterId: string, sources: (string | undefined)[]) {
      const local = new Set(chapters.get(chapterId)?.packs.map(packKey));
      const extra = new Map<string, string>();
      for (const source of sources) {
        if (!source || source === chapterId) continue;
        for (const pack of chapters.get(source)?.packs ?? []) {
          const key = packKey(pack);
          if (!local.has(key)) extra.set(key, pack.name);
        }
      }
      return [...extra.values()].join(message(site, "validation.separator"));
    }
    const ordered = [...campaign.chapters].sort((a, b) => a.order - b.order);
    for (const [index, chapter] of ordered.entries()) {
      const rule = chapter.requires;
      if (!rule) continue;
      const packs = extraPacks(chapter.id, "quests" in rule
        ? rule.quests.map(id => locations.get(id)) : [ordered[index - 1]?.id]);
      if (!packs) continue;
      issues.push({ code: "addons.chapterCross", severity: "info",
        loc: { campaignId: campaign.id, chapterId: chapter.id, field: "requires" },
        message: message(site, "ui.addons.chapterCross", {
          chapter: resolveProjectText(ctx.lang, site, chapter.titleKey).value || chapter.id, packs, policy }) });
    }
    for (const quest of campaign.quests) {
      if (!quest.deps.length) continue;
      const packs = extraPacks(quest.chapterId, quest.deps.map(id => locations.get(id)));
      if (!packs) continue;
      issues.push({ code: "addons.cross", severity: "info",
        loc: { campaignId: campaign.id, chapterId: quest.chapterId, pageId: quest.pageId, questId: quest.id, field: "deps" },
        message: message(site, "ui.addons.cross", {
          quest: resolveProjectText(ctx.lang, site, quest.titleKey).value || quest.id, packs, policy }) });
    }
  }
  return issues;
}

/** Conditions a player may already meet at the moment a quest unlocks. */
const INSTANT_CONDITIONS = new Set<string>(["collect", "enchanted_item", "has_tag", "scoreboard", "reach_area", "reach_height", "reach_dimension", "reach_biome", "nearby_block", "nearby_energy", "build_structure", "active_multiblock", "enter_structure"]);

function validateProject(config: QuestConfig, ctx: ValidateContext, bountyDetails = false): Issue[] {
  const issues: Issue[] = [];
  const site = ctx.siteLocale ?? "zh_CN";
  const push = (issue: Issue) => issues.push(issue);
  const bundleNames = new Map<string, Issue["loc"]>();
  const reportedTime = { day: false, night: false, download: false };
  const noteMissingTime = (time: "day" | "night") => {
    const known = time === "day" ? ctx.timeIcons?.dayKnownMissing : ctx.timeIcons?.nightKnownMissing;
    if (known) {
      if (reportedTime[time]) return;
      reportedTime[time] = true;
      push({ severity: "error", code: "when.art", message: message(site, time === "day"
        ? "validation.missingDaytimeClockImageEditorArtItemsClock"
        : "validation.missingNighttimeClockImageEditorArtItemsClock") });
      return;
    }
    if (ctx.timeIcons?.downloadFailed && !reportedTime.download) {
      reportedTime.download = true;
      push({ severity: "warning", code: "when.art.download", message: message(site, "validation.vanillaArtDownloadFailed") });
    }
  };

  for (const id of dupes(config.campaigns.map((campaign) => campaign.id))) {
    push({ severity: "error", code: "id.duplicate", message: message(site, "validation.duplicateCampaignIDP0", { p0: id }) });
  }

  const book = projectBook(config.campaigns, ctx.bookTarget, ctx.skin.id);
  const canvas = canvasViewport(book, ctx.skin.id);
  const detailSlots = detailSlotCount(config);
  // Without its extra detail slots the page would fit, so say where they come from.
  const wideNote = (slots: number) => {
    if (detailSlots <= DETAIL_SLOTS || slots - (detailSlots - DETAIL_SLOTS) > CONTAINER_SLOTS) return "";
    const related = config.campaigns.some(campaign => campaign.quests.some(quest => quest.related)) ? RELATED_SLOTS : 0;
    const blocks = blockSlotCount(config), wide = detailSlots - DETAIL_SLOTS - related - blocks;
    const blockNote = blocks ? message(site, "validation.structures.slots", { slots: blocks }) : "";
    if (config.ingameEditing) return message(site, "validation.editing.slots", { slots: wide }) + blockNote;
    return (wide ? message(site, "validation.wideDetailSlots", { slots: wide }) : "") + (related ? message(site, "validation.related.slots", { slots: related }) : "") + blockNote;
  };
  // A manually forced zoom can crop a valid project; report that in the simulator.
  const overflows = canvasOverflows(book).filter(({ scale }) => scale === 1);
  if (ctx.skin.id !== "journal" && overflows.length) push({ severity: "warning", code: "layout.canvasfit",
    message: (message(site, "validation.theQuestBookP0P1ExceedsTheAvailable", { p0: book.width, p1: book.height })) +
      overflows.map(({ width, height, scale, canvas }) =>
        `${width}×${height} / GUI ${scale}${message(site, "validation.openParenthesis")}${Math.floor(canvas.width)}×${Math.floor(canvas.height)}${message(site, "validation.closeParenthesis")}`).join(message(site, "validation.separator")),
  });
  if (!bountyDetails) for (const issue of soundIssues(config, ctx)) push(issue);
  if (!bountyDetails) for (const issue of [...backgroundIssues(config, ctx.backgrounds, site, ctx.skin.id !== "journal", !!canvasBlock(config, ctx.skin.id)), ...stationIssues(config, ctx, site)]) push(issue);
  for (const campaign of config.campaigns) {
    const loc = { campaignId: campaign.id };
    if (ctx.progressModeLocked && ctx.lockedModes && ctx.lockedModes[campaign.id] && ctx.lockedModes[campaign.id] !== campaign.progressMode) {
      push({
        severity: "error",
        code: "mode.frozen",
        message: message(site, "validation.campaignP0HasBeenExportedItsProgressMode", { p0: campaign.id }),
        loc,
      });
    }
    if (!campaign.titleKey.startsWith(`tzgq.campaign.${campaign.id}.`)) {
      push({ severity: "error", code: "id.syntax", message: message(site, "validation.campaignTitleKeysMustStartWithTzgqCampaign", { p0: campaign.id }), loc });
    }
    for (const id of dupes(campaign.chapters.map((chapter) => chapter.id))) {
      push({ severity: "error", code: "id.duplicate", message: message(site, "validation.duplicateChapterIDP0", { p0: id }), loc });
    }
    for (const id of dupes(campaign.quests.map((quest) => quest.id))) {
      push({ severity: "error", code: "id.duplicate", message: message(site, "validation.duplicateQuestIDP0", { p0: id }), loc });
    }
    const questById = new Map(campaign.quests.map((quest) => [quest.id, quest]));
    const cycle = deadlockPath(campaign);
    if (cycle) {
      const quest = campaign.quests.find(entry => cycle.includes(`q:${entry.id}`));
      const chapterId = cycle.find(id => id.startsWith("c:"))?.slice(2) ?? quest?.chapterId;
      push({ severity: "error", code: "dep.cycle", message: message(site, "validation.circularDependencyP0", { p0: cycle.map(id => id.slice(2)).join(" → ") }),
        loc: { ...loc, chapterId, questId: quest?.id, field: quest ? "deps" : "requires" } });
    }
    const ordered = [...campaign.chapters].sort((a, b) => a.order - b.order);
    const tied = dupes(ordered.map(chapter => String(chapter.order))).length > 0;

    // Chapter sidebar groups (docs/spec/chapter-sidebar.md §3).
    const groups = campaign.chapterGroups ?? [];
    const groupIds = new Set(groups.map(group => group.id));
    for (const id of dupes(groups.map(group => group.id))) {
      push({ severity: "error", code: "campaign.group.duplicate", message: message(site, "validation.duplicateChapterGroupIDP0", { p0: id }), loc });
    }
    for (const group of groups) {
      if (!campaign.chapters.some(chapter => chapter.group === group.id)) {
        push({ severity: "warning", code: "campaign.group.empty", message: message(site, "validation.groupEmpty", { title: resolveProjectText(ctx.lang, site, group.titleKey).value || group.id }), loc });
      }
    }
    if (campaign.chapters.length + groups.length > 99) {
      push({ severity: "error", code: "campaign.sidebar.too_many", message: message(site, "validation.aCampaignCanHaveUpTo99Chapters"), loc });
    }
    for (const chapter of campaign.chapters) {
      if (chapter.group && !groupIds.has(chapter.group)) {
        push({ severity: "error", code: "chapter.group.unknown", message: message(site, "validation.unknownChapterGroupP0", { p0: chapter.group }), loc: { ...loc, chapterId: chapter.id, field: "group" } });
      }
      const englishChapter = ctx.lang.en_US?.[chapter.titleKey] ?? "";
      if (FONT_FALLBACK_MARKS.test(englishChapter)) {
        push({ severity: "warning", code: "font.fallback", message: message(site, "validation.fontFallback"),
          loc: { ...loc, chapterId: chapter.id, field: "titleKey" } });
      }
      for (const [locale, strings] of Object.entries(ctx.lang ?? {})) {
        const name = strings[chapter.titleKey];
        if (name && sidebarLabel(name, chapter.group ? "member" : "chapter")[0] !== name.trim()) {
          push({ severity: "warning", code: "chapter.title.too_long", message: message(site, "validation.theChapterTitleWillBeShortenedToP0", { p0: sidebarLabel(name, chapter.group ? "member" : "chapter")[0], p1: locale }),
            loc: { ...loc, chapterId: chapter.id, field: "titleKey" } });
          break;
        }
      }
    }
    for (const chapter of campaign.chapters) {
      const target = { ...loc, chapterId: chapter.id, field: "requires" };
      const requires = chapter.requires;
      if (requires && "previousChapter" in requires && (ordered[0] === chapter || tied)) {
        push({ severity: "error", code: "chapter.previous", message: message(site, "validation.aPreviousChapterIsRequiredMakeSureThe"), loc: target });
      }
      if (requires && "quests" in requires) {
        for (const id of new Set(requires.quests)) {
          const prerequisite = questById.get(id);
          if (!prerequisite || prerequisite.chapterId === chapter.id) {
            push({ severity: "error", code: "chapter.requires", message: message(site, "validation.prerequisiteQuestP0IsMissingOrBelongsTo", { p0: id }), loc: target });
          }
        }
        if (!requires.quests.length) push({ severity: "error", code: "chapter.requires", message: message(site, "validation.selectAtLeastOnePrerequisiteQuest"), loc: target });
      }
      if (!requires && chapter.hiddenUntilUnlocked) push({ severity: "warning", code: "chapter.hidden", message: message(site, "validation.aChapterThatIsAlwaysUnlockedCannotBe"), loc: target });

      for (const id of dupes(chapter.pages.map((page) => page.id))) {
        push({ severity: "error", code: "id.duplicate", message: message(site, "validation.duplicatePageIDP0", { p0: id }), loc: { ...loc, chapterId: chapter.id } });
      }
      if (!chapter.titleKey.startsWith(`tzgq.campaign.${campaign.id}.`)) {
        push({ severity: "error", code: "id.syntax", message: message(site, "validation.theChapterTitleKeyMustStartWithThe"), loc: { ...loc, chapterId: chapter.id } });
      }
      considerIcon(site, chapter.icon, ctx, { ...loc, chapterId: chapter.id }, push);
    }

    const exclusive = exclusiveGroups(campaign, true);
    if (exclusive.size) {
      const name = (quest: Quest) => resolveProjectText(ctx.lang, site, quest.titleKey).value || quest.id;
      const at = (quest: Quest, field = "exclusiveGroup") => ({ ...loc, chapterId: quest.chapterId, pageId: quest.pageId, questId: quest.id, field });
      for (const members of exclusive.values()) {
        if (members.length < 2) {
          push({ severity: "warning", code: "exclusive.single", message: message(site, "validation.exclusiveSingle", { quest: name(members[0]) }), loc: at(members[0]) });
          continue;
        }
        if (members.length > EXCLUSIVE_LIMIT) push({ severity: "error", code: "exclusive.limit",
          message: message(site, "validation.exclusiveLimit", { count: members.length, max: EXCLUSIVE_LIMIT }), loc: at(members[EXCLUSIVE_LIMIT]) });
        for (const quest of members) {
          if (quest.repeatable) push({ severity: "error", code: "exclusive.repeatable", message: message(site, "validation.exclusiveRepeatable", { quest: name(quest) }), loc: at(quest) });
          if (quest.conditions.length && quest.conditions.every(entry => INSTANT_CONDITIONS.has(entry.type) && !("consume" in entry && entry.consume))) {
            push({ severity: "info", code: "exclusive.instant", message: message(site, "validation.exclusiveInstant", { quest: name(quest) }), loc: at(quest) });
          }
        }
      }
      const needs = requiredQuests(campaign);
      const stuck = new Set<string>();
      for (const quest of campaign.quests) {
        const own = needs.quests.get(quest.id) ?? new Set<string>();
        const pair = exclusiveConflict(campaign, new Set([...own, quest.id]), quest);
        if (pair) stuck.add(quest.id);
      }
      for (const quest of campaign.quests) {
        const own = needs.quests.get(quest.id) ?? new Set<string>();
        // Report where a dead end starts, not everything behind it.
        if (!stuck.has(quest.id) || [...own].some(id => id !== quest.id && stuck.has(id))) continue;
        const pair = exclusiveConflict(campaign, new Set([...own, quest.id]), quest)!;
        push({ severity: "error", code: "exclusive.impossible",
          message: message(site, "validation.exclusiveImpossible", { quest: name(quest), a: name(pair[0]), b: name(pair[1]) }), loc: at(quest, "deps") });
      }
      for (const chapter of campaign.chapters) {
        if (!chapter.requires || !("quests" in chapter.requires)) continue;
        const own = needs.chapters.get(chapter.id) ?? new Set<string>();
        const pair = exclusiveConflict(campaign, own);
        if (pair && ![...own].some(id => stuck.has(id))) push({ severity: "error", code: "exclusive.chapter",
          message: message(site, "validation.exclusiveChapter", { chapter: resolveProjectText(ctx.lang, site, chapter.titleKey).value || chapter.id, a: name(pair[0]), b: name(pair[1]) }),
          loc: { ...loc, chapterId: chapter.id, field: "requires" } });
      }
    }

    for (const quest of campaign.quests) {
      const qloc = { ...loc, chapterId: quest.chapterId, pageId: quest.pageId, questId: quest.id };
      const chapter = campaign.chapters.find((entry) => entry.id === quest.chapterId);
      const page = chapter?.pages.find((entry) => entry.id === quest.pageId);
      if (!chapter || !page) {
        push({ severity: "error", code: "node.orphan", message: message(site, "validation.questP0HasNoMatchingChapterOrPage", { p0: quest.id }), loc: qloc });
      }
      if (!isConfigId(quest.id)) push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidQuestIDP0", { p0: quest.id }), loc: { ...qloc, field: "id" } });
      const idLength = campaign.id.length + quest.id.length;
      const idBudget = questKeyBudget(campaign.progressMode);
      if (idLength > idBudget) {
        push({
          severity: "error",
          code: "id.keylength",
          message: message(site, "validation.theCampaignAndQuestIDsTotalP0Characters", { p0: idLength, p1: idBudget }),
          loc: { ...qloc, field: "id" },
        });
      }
      const revealLoc = { ...qloc, field: "deps" };
      if ((quest.reveal || quest.revealEmpty) && !separateReveal(quest)) {
        push({ severity: "info", code: "reveal.ignored", message: message(site, "ui.reveal.ignored"), loc: revealLoc });
      }
      if (separateReveal(quest) && quest.reveal && !quest.deps.length) {
        push({ severity: "warning", code: "reveal.noUnlock", message: message(site, "ui.reveal.noUnlock"), loc: revealLoc });
      }
      if (quest.visibility === "hidden" && !revealIds(quest).length) {
        push({ severity: "warning", code: "reveal.empty", message: message(site, "ui.reveal.empty"), loc: revealLoc });
      }
      for (const id of new Set(quest.reveal?.quests)) {
        if (!questById.has(id)) {
          push({ severity: "error", code: "reveal.missing", message: message(site, "ui.reveal.missing", { id }), loc: revealLoc });
        } else if (separateReveal(quest) && !quest.deps.includes(id) && deadlockPath({
          ...campaign, quests: campaign.quests.map(q => q === quest ? { ...q, deps: [id], depMode: "all" } : q),
        }, quest.id)) {
          push({ severity: "warning", code: "reveal.cycle", message: message(site, "ui.reveal.cycle", { id }), loc: revealLoc });
        }
      }
      const relatedLoc = { ...qloc, field: "related" };
      for (const id of quest.related?.quests ?? []) if (id === quest.id || !questById.has(id)) {
        push({ severity: "error", code: "related.missing", message: message(site, "validation.related.missing", { id }), loc: relatedLoc });
      }
      const broken = new Set<string>(), spoiled = new Set<string>();
      let linksQuest = false;
      for (const strings of Object.values(ctx.lang)) for (const link of descriptionLinks(strings[quest.descriptionKey] ?? "")) {
        // "[text](word)" is ordinary text unless the word is a quest.
        if (link.type !== "quest" || link.short && !questById.has(link.id)) continue;
        const target = questById.get(link.id);
        if (!target) broken.add(link.id);
        else {
          linksQuest = true;
          if (!link.caption && separateReveal(target)) spoiled.add(link.id);
        }
      }
      for (const id of broken) push({ severity: "warning", code: "related.link", message: message(site, "validation.related.link", { id }), loc: { ...qloc, field: "description" } });
      for (const id of spoiled) push({ severity: "info", code: "related.spoiler", message: message(site, "validation.related.spoiler", { id }), loc: { ...qloc, field: "description" } });
      // The journal has its own "Related" button for links.
      if (linksQuest && !quest.related && ctx.skin.id !== "journal") push({ severity: "warning", code: "related.off", message: message(site, "validation.related.off"), loc: relatedLoc });
      const listed = quest.related && new Set([...quest.related.quests ?? [], ...linkedQuestIds(campaign, quest, ctx.lang)]).size;
      if (listed && listed > RELATED_LIMIT) push({ severity: "warning", code: "related.many",
        message: message(site, "validation.related.many", { count: listed, max: RELATED_LIMIT }), loc: relatedLoc });
      for (const dep of quest.deps) {
        if (dep === quest.id) push({ severity: "error", code: "dep.self", message: message(site, "validation.questP0DependsOnItself", { p0: quest.id }), loc: { ...qloc, field: "deps" } });
        else if (!questById.has(dep)) push({ severity: "error", code: "dep.missing", message: message(site, "validation.missingPrerequisiteP0", { p0: dep }), loc: { ...qloc, field: "deps" } });
      }
      if (quest.depMode === "count" && (!Number.isSafeInteger(quest.depCount) || quest.depCount! < 1 ||
          quest.depCount! > new Set(quest.deps).size)) {
        push({ severity: "error", code: "dep.count", message: message(site, "validation.thePrerequisiteCountMustBeBetween1And", { p0: new Set(quest.deps).size }),
          loc: { ...qloc, field: "depCount" } });
      }
      for (const [group, key] of [["conditions", "validation.tooManyConditions"], ["rewards", "validation.tooManyRewards"]] as const) {
        const count = quest[group].length;
        if (count > DETAIL_LIMIT) push({ severity: "error", code: "detail.limit",
          message: message(site, key, { id: quest.id, count, max: DETAIL_LIMIT }), loc: { ...qloc, field: `${group}.${DETAIL_LIMIT}` } });
      }
      for (const [locale, strings] of Object.entries(ctx.lang)) {
        if ([...(strings[quest.descriptionKey] ?? "")].length > DESCRIPTION_LIMIT) {
          push({ severity: "error", code: "detail.description", message: message(site, "validation.theP0QuestDescriptionInP1ExceedsP2", { p0: quest.id, p1: locale, p2: DESCRIPTION_LIMIT }), loc: { ...qloc, field: "description" } });
        }
      }
      for (const [collection, entries] of [["conditions", quest.conditions], ["rewards", quest.rewards]] as const) {
        for (const [index, entry] of entries.entries()) {
          const field = "itemId" in entry ? "itemId" : "blockId" in entry ? "blockId" : "entityId" in entry && entry.entityId ? "entityId" :
            "biomeId" in entry ? "biomeId" : "dimensionId" in entry ? "dimensionId" : undefined;
          const target = field ? (entry as Record<string, unknown>)[field] : undefined;
          if (field !== "biomeId" && field !== "dimensionId" && typeof target === "string" && target && !entry.textKey && !detailName(target, entry.type, ctx.itemNames)) {
            push({ severity: "warning", code: "detail.name", message: message(site, "validation.questP0HasNoDisplayNameForP1", { p0: quest.id, p1: target }),
              loc: { ...qloc, field: `${collection}.${index}.${field}` } });
          }
        }
      }
      if ((quest.recipes?.length ?? 0) > RECIPE_LIMIT) push({ severity: "error", code: "recipe.limit",
        message: message(site, "validation.recipe.limit", { id: quest.id, count: quest.recipes!.length, max: RECIPE_LIMIT }), loc: { ...qloc, field: "recipes" } });
      const structures = allStructures(quest);
      if (structures.length) {
        const at = { ...qloc, field: "structures" }, kinds = usedBlocks(quest).length, count = pictureCount(quest);
        if (count > PICTURE_LIMIT) push({ severity: "error", code: "structures.limit", message: message(site, "validation.structures.limit", { id: quest.id, count, max: PICTURE_LIMIT }), loc: at });
        if (kinds > STRUCTURE_LIMITS.blocks) push({ severity: "error", code: "structures.kinds", message: message(site, "validation.structures.kinds", { id: quest.id, count: kinds, max: STRUCTURE_LIMITS.blocks }), loc: at });
        for (const [index, part] of (quest.structures ?? []).entries()) if (!part.cells.some(Boolean)) push({ severity: "error", code: "structures.empty", message: message(site, "validation.structures.empty", { id: quest.id, n: index + 1 }), loc: at });
        const icons = structures.reduce((sum, part) => sum + structureView(part, structureRoom(part, "dark")).cells.length, 0);
        if (icons > STRUCTURE_LIMITS.icons) push({ severity: "warning", code: "structures.heavy", message: message(site, "validation.structures.heavy", { id: quest.id, count: icons, max: STRUCTURE_LIMITS.icons }), loc: at });
        for (const id of usedBlocks(quest)) if (!detailName(id, "item", ctx.itemNames)) push({ severity: "warning", code: "detail.name", message: message(site, "validation.questP0HasNoDisplayNameForP1", { p0: quest.id, p1: id }), loc: at });
      }
      recipeIssues(config, ctx, quest.recipes ?? [], quest.id, "validation.recipe.", index => ({ ...qloc, field: `recipes.${index}` })).forEach(push);
      for (const id of dupes((quest.recipes ?? []).map(recipe => recipe.id))) {
        push({ severity: "error", code: "id.duplicate", message: message(site, "validation.recipe.duplicate", { id }), loc: qloc });
      }
      if (quest.conditions.length === 0) {
        push({ severity: "error", code: "condition.empty", message: message(site, "validation.questP0HasNoConditions", { p0: quest.id }), loc: { ...qloc, field: "conditions" } });
      }
      for (const id of dupes(quest.conditions.map((condition) => condition.id))) {
        push({ severity: "error", code: "id.duplicate", message: message(site, "validation.duplicateConditionIDP0", { p0: id }), loc: qloc });
      }
      for (const id of dupes(quest.rewards.map((reward) => reward.id))) {
        push({ severity: "error", code: "id.duplicate", message: message(site, "validation.duplicateRewardIDP0", { p0: id }), loc: qloc });
      }
      for (const [index, condition] of quest.conditions.entries()) {
        const at = (field: string) => ({ ...qloc, field: `conditions.${index}.${field}` });
        if (condition.type === "nearby_block" &&
          (!Number.isInteger(condition.radius) || condition.radius < 2 || condition.radius > 8)) {
          push({ severity: "error", code: "nearby.radius", message: message(site, "ui.nearbyRadiusError"), loc: at("radius") });
        }
        if (condition.type === "nearby_energy") {
          if (!Number.isInteger(condition.radius) || condition.radius < ENERGY_RADIUS.min || condition.radius > ENERGY_RADIUS.max) {
            push({ severity: "error", code: "energy.radius", message: message(site, "ui.integerBounds", ENERGY_RADIUS), loc: at("radius") });
          }
          if (!isPositiveInt(condition.amount) || condition.amount > MAX_ENERGY) {
            push({ severity: "error", code: "energy.amount", message: message(site, condition.resource ? "ui.storage.amountError" : "ui.energy.amountError"), loc: at("amount") });
          }
          if (!condition.blockId && !targetsFor(condition.resource).includes(condition.target) || !condition.resource && condition.content) {
            push({ severity: "error", code: "energy.target", message: message(site, "ui.storage.targetError"), loc: at("target") });
          }
          const problem = condition.blockId && tankProblem(condition.resource, conditionTargets(condition), condition.amount);
          if (problem) push({ severity: "warning", code: "energy.tank", message: message(site, `ui.storage.tank.${problem}`), loc: at(problem === "size" ? "amount" : "blockId") });
          if (!hasEnergyPack(ctx.importedResources)) {
            push({ severity: "warning", code: "energy.pack", message: message(site, "ui.energy.pack"), loc: at("target") });
          }
        }
        if (condition.type === "active_multiblock") {
          if (!Number.isInteger(condition.radius) || condition.radius < ENERGY_RADIUS.min || condition.radius > ENERGY_RADIUS.max) {
            push({ severity: "error", code: "multiblock.radius", message: message(site, "ui.integerBounds", ENERGY_RADIUS), loc: at("radius") });
          }
          if (!hasEnergyPack(ctx.importedResources)) {
            push({ severity: "warning", code: "multiblock.pack", message: message(site, "ui.energy.pack"), loc: at("blockId") });
          }
        }
        if (condition.type === "build_structure") {
          const blocks = condition.cells.filter(Boolean).length;
          if (!cellsFit(condition)) push({ severity: "error", code: "build.cells", message: message(site, "ui.build.damaged"), loc: at("cells") });
          else if (!blocks) push({ severity: "error", code: "build.empty", message: message(site, "ui.build.empty"), loc: at("cells") });
          else if (blocks < 3) push({ severity: "warning", code: "build.few", message: message(site, "ui.build.few"), loc: at("cells") });
          else if (onlyCommon(condition)) push({ severity: "warning", code: "build.common", message: message(site, "ui.build.common"), loc: at("cells") });
        }
        if (condition.type === "enchanted_item") {
          const warn = (code: string, key: string, args = {}) => push({ severity: "warning", code, message: message(site, key, args), loc: at("enchantments") });
          for (const need of condition.enchantments) {
            const known = ENCHANTS[need.id];
            if (!known) { push({ severity: "error", code: "enchant.unknown", message: message(site, "ui.enchanted.unknown", { name: need.id }), loc: at("enchantments") }); continue; }
            const name = message(site, enchantKey(need.id));
            if (need.level > known.max) warn("enchant.level", "ui.enchanted.level", { name, max: known.max });
            if (!enchantFits(need.id, condition)) warn("enchant.item", "ui.enchanted.misfit", { name });
          }
          if (!condition.match && enchantConflict(condition.enchantments)) warn("enchant.conflict", "ui.enchanted.conflict");
        }
        if (!knownCondition(condition.type)) {
          push({ severity: "error", code: "type.unknown", message: message(site, "validation.unknownConditionTypeP0", { p0: condition.type }), loc: qloc });
        }
        if ("count" in condition && !isPositiveInt(condition.count)) {
          push({ severity: "error", code: "count.invalid", message: message(site, "validation.enterAPositiveIntegerForTheCountOf", { p0: condition.id }), loc: at("count") });
        }
        if (condition.type === "kill" || condition.type === "tame" || condition.type === "breed") {
          if (condition.type === "breed" && [condition.entityId, ...condition.entityIds ?? []].some(id => id === "minecraft:villager_v2" || id === "minecraft:villager")) {
            push({ severity: "warning", code: "breed.villager", message: message(site, "ui.breed.villager"), loc: at("entityId") });
          }
          const hasEntity = condition.entityId !== undefined;
          const hasFamily = condition.family !== undefined;
          if (hasEntity === hasFamily && (condition.type === "kill" || hasFamily || condition.entityIds?.length)) {
            push({
              severity: "error",
              code: "kill.target",
              message: hasEntity ? (message(site, "validation.chooseEitherAnEntityIDOrAFamily")) : (message(site, "validation.enterAnEntityIDOrAFamilyFor")),
              loc: at(hasEntity ? "family" : "entityId"),
            });
          }
          if (hasFamily && !isFamilyId(condition.family!)) {
            push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidEntityFamilyP0", { p0: condition.family }), loc: at("family") });
          }
        }
        for (const key of toolWarnings(condition, ctx.importedResources)) {
          push({ severity: "warning", code: key, message: message(site, key), loc: at("when.tool") });
        }
        const conditionId = condition.id;
        if ("when" in condition && condition.when) {
          const allowed = (condition.type === "kill" || condition.type === "tame" || condition.type === "breed") || condition.type === "break_block" || condition.type === "place_block"
            || condition.type === "use_item" || condition.type === "interact_entity";
          if (!allowed) {
            push({ severity: "error", code: "when.unsupported", message: message(site, "validation.conditionP0DoesNotSupportAdditionalRequirements", { p0: conditionId }), loc: at("when") });
          } else {
            const when = condition.when;
            const invalid = (field: string, key: string) =>
              push({ severity: "error", code: key, message: message(site, key), loc: at("when." + field) });
            const idsValid = (ids: string[]) => ids.length >= 1 && ids.length <= 8 &&
              new Set(ids).size === ids.length && ids.every(isResourceId);
            if (when.held) {
              const { itemIds, itemTag, empty } = when.held;
              if (!supportsHeld(condition.type)) invalid("held", "ui.tool.unsupported");
              if (!empty && !itemIds?.length && !itemTag) invalid("held", "ui.tool.required");
              if (itemIds && !idsValid(itemIds)) invalid("held.itemIds", "ui.tool.ids");
              if (itemTag !== undefined && !isResourceId(itemTag)) invalid("held.itemTag", "ui.tool.ids");
            }
            if (when.onBlock) {
              if (condition.type !== "use_item") invalid("onBlock", "ui.tool.unsupported");
              if (!idsValid(when.onBlock.blockIds ?? [])) invalid("onBlock.blockIds", "ui.tool.ids");
            }
            if (when.biome && !when.biome.length) {
              push({ severity: "error", code: "when.biome", message: message(site, "validation.selectAtLeastOneBiomeForConditionP0", { p0: condition.id }), loc: at("when") });
            }
            if (when.biome && when.biome.length > 8) {
              push({ severity: "error", code: "when.biome", message: message(site, "validation.selectUpTo8BiomesForConditionP0", { p0: condition.id }), loc: at("when") });
            }
            if (when.biome && new Set(when.biome).size !== when.biome.length) {
              push({ severity: "error", code: "when.biome", message: message(site, "validation.removeDuplicateBiomesFromConditionP0", { p0: condition.id }), loc: at("when") });
            }
            if (when.height && when.height.min === undefined && when.height.max === undefined) {
              push({ severity: "error", code: "when.height", message: message(site, "validation.setAMinimumOrMaximumHeightForCondition", { p0: condition.id }), loc: at("when") });
            }
            if (when.height?.min !== undefined && when.height.max !== undefined && when.height.min > when.height.max) {
              push({ severity: "error", code: "when.height", message: message(site, "validation.theMinimumHeightForConditionP0CannotExceed", { p0: condition.id }), loc: at("when") });
            }
            if (when.area) {
              for (let axis = 0; axis < 3; axis++) {
                if (when.area.min[axis] > when.area.max[axis]) {
                  push({ severity: "error", code: "area.bounds", message: message(site, "validation.theMinimumCoordinateMustNotExceedTheMaximum"), loc: at("when") });
                  break;
                }
              }
            }
            if (when.dimension && when.area && when.dimension !== when.area.dimensionId) {
              push({ severity: "error", code: "when.dimension", message: message(site, "validation.theDimensionForConditionP0MustMatchThe", { p0: condition.id }), loc: at("when") });
            }
            if (when.time === "day" && ctx.timeIcons && !ctx.timeIcons.day) noteMissingTime("day");
            if (when.time === "night" && ctx.timeIcons && !ctx.timeIcons.night) noteMissingTime("night");
          }
        }
        if (condition.type === "reach_height") {
          if (typeof condition.y !== "number" || !Number.isFinite(condition.y)) {
            push({ severity: "error", code: "count.invalid", message: message(site, "validation.theHeightForConditionP0MustBeA", { p0: condition.id }), loc: at("y") });
          }
          if (condition.direction !== "above" && condition.direction !== "below") {
            push({ severity: "error", code: "count.invalid", message: message(site, "validation.theHeightDirectionForConditionP0MustBe", { p0: condition.id }), loc: at("direction") });
          }
        }
        if (condition.type === "enter_structure") {
          const key = "structure:" + condition.structureId;
          if (!ctx.itemNames?.[key] && !ctx.removedResourceIds?.includes(key)) push({ severity: "error", code: "structure.missing",
            loc: at("structureId"), message: message(site, "ui.structure.missing", { id: condition.structureId }) });
          const radius = condition.radius ?? 32;
          if (!Number.isInteger(radius) || radius < 16 || radius > 64) push({ severity: "error", code: "structure.radius",
            loc: at("radius"), message: message(site, "ui.structure.radius") });
        }
        if (condition.type === "reach_area") {
          const validVec = (v: unknown): v is [number, number, number] =>
            Array.isArray(v) && v.length === 3 && v.every(n => typeof n === "number" && Number.isFinite(n));
          if (!validVec(condition.min)) {
            push({ severity: "error", code: "count.invalid", message: message(site, "validation.enterThreeFiniteNumbersForTheMinimumCoordinates", { p0: condition.id }), loc: at("min") });
          }
          if (!validVec(condition.max)) {
            push({ severity: "error", code: "count.invalid", message: message(site, "validation.enterThreeFiniteNumbersForTheMaximumCoordinates", { p0: condition.id }), loc: at("max") });
          }
          if (validVec(condition.min) && validVec(condition.max)) {
            for (let axis = 0; axis < 3; axis++) {
              if (condition.min[axis] > condition.max[axis]) {
                push({ severity: "error", code: "area.bounds", message: message(site, "validation.theMinimumCoordinateMustNotExceedTheMaximum"), loc: at("max") });
                break;
              }
            }
          }
        }
        if (condition.type === "has_tag" && (typeof condition.tag !== "string" || !isTagText(condition.tag))) {
          push({ severity: "error", code: "id.syntax", message: message(site, "validation.tagsMustContain164CharactersAndNo"), loc: at("tag") });
        }
        if (condition.type === "scoreboard") {
          if (typeof condition.objective !== "string" || !isObjectiveText(condition.objective)) {
            push({ severity: "error", code: "id.syntax", message: message(site, "validation.scoreboardObjectivesMustContain132CharactersAnd"), loc: at("objective") });
          }
          if (typeof condition.min !== "number" || !Number.isSafeInteger(condition.min)) {
            push({ severity: "error", code: "count.invalid", message: message(site, "validation.theMinimumScoreForConditionP0MustBe", { p0: condition.id }), loc: at("min") });
          }
        }
        if (condition.type === "script_event" && (typeof condition.eventId !== "string" || !isResourceId(condition.eventId))) {
          push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidEventIDP0", { p0: condition.eventId }), loc: at("eventId") });
        }
        for (const field of ["itemId", "blockId", "entityId", "dimensionId", "biomeId"] as const) {
          if (field in condition) {
            const value = (condition as Record<string, unknown>)[field];
            if (typeof value === "string" && !/^[a-z0-9_]+:[a-z0-9_./]+$/.test(value)) {
              push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidResourceIDP0", { p0: value }), loc: at(field) });
            }
          }
        }
        for (const field of ["itemIds", "blockIds", "entityIds"] as const) {
          const list = (condition as Record<string, unknown>)[field];
          if (list === undefined) continue;
          if (!Array.isArray(list) || list.length === 0 || list.length > 32) {
            push({ severity: "error", code: "anyof.size", message: message(site, "validation.conditionP0Requires132AlternativeTargets", { p0: condition.id }), loc: at(field) });
            continue;
          }
          for (const value of list) {
            if (typeof value !== "string" || !/^[a-z0-9_]+:[a-z0-9_./]+$/.test(value)) {
              push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidResourceIDP0", { p0: String(value) }), loc: at(field) });
            }
          }
        }
        if (condition.type === "collect" && condition.sameItem && !isAnyOf(condition)) {
          push({ severity: "info", code: "collect.noAlternatives", message: message(site, "ui.sameItem.unused"), loc: at("sameItem") });
        }
        if ("itemTag" in condition && condition.itemTag !== undefined && !/^[a-z0-9_]+:[a-z0-9_./]+$/.test(condition.itemTag)) {
          push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidItemTagP0", { p0: condition.itemTag }), loc: at("itemTag") });
        }
        if ("group" in condition && condition.group !== undefined && !itemFamily(condition.group)) {
          push({ severity: "warning", code: "anyof.group", message: message(site, "validation.conditionP0ReferencesAnUnknownItemFamilyP1", { p0: condition.id, p1: condition.group }), loc: at("group") });
        }
        if ((condition.type === "kill" || condition.type === "tame" || condition.type === "breed") && condition.family !== undefined && condition.entityIds?.length) {
          push({ severity: "error", code: "kill.target", message: message(site, "validation.killConditionsUsingAFamilyCannotIncludeAlternative"), loc: at("entityIds") });
        }
        if (condition.textKey && (!isLangKey(condition.textKey) ||
            (isConditionTextKey(condition.textKey) && !condition.textKey.startsWith(`tzgq.campaign.${campaign.id}.`)))) {
          push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidConditionTextKey"), loc: at("textKey") });
        }
      }
      const validateLeafReward = (leaf: Record<string, unknown>, baseField: string, label: string) => {
        const atLeaf = (field: string) => ({ ...qloc, field: `${baseField}.${field}` });
        const type = leaf.type;
        const checkItem = (itemId: unknown, count: unknown, path = "") => {
          if (typeof itemId !== "string" || !isResourceId(itemId)) {
            push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidResourceIDP0", { p0: String(itemId ?? "") }), loc: atLeaf(path + "itemId") });
          }
          if (!isItemRewardCount(count)) push({ severity: "error", code: "count.invalid", message: message(site, "validation.enterAPositiveIntegerOrAnAscendingRange", { p0: label }), loc: atLeaf(path + "count") });
        };
        if (type === "item") {
          checkItem(leaf.itemId, leaf.count);
        } else if (type === "bundle") {
          if (typeof leaf.textKey !== "string" || !isLangKey(leaf.textKey)) {
            push({ severity: "error", code: "reward.bundle.name", message: message(site, "validation.bundle.name"), loc: atLeaf("textKey") });
          } else {
            bundleNames.set(leaf.textKey, atLeaf("textKey"));
          }
          if (typeof leaf.icon === "string" && leaf.icon) considerIcon(site, leaf.icon, ctx, atLeaf("icon"), push);
          if (!Array.isArray(leaf.items) || leaf.items.length < 2 || leaf.items.length > 8) {
            push({ severity: "error", code: "reward.bundle.size", message: message(site, "validation.bundle.size"), loc: atLeaf("items") });
          } else {
            const ids = new Set<string>();
            leaf.items.forEach((item, index) => {
              const id = item?.itemId;
              checkItem(id, item?.count, `items.${index}.`);
              if (!id || typeof id !== "string") return;
              if (ids.has(id)) push({ severity: "warning", code: "reward.bundle.duplicate",
                message: message(site, "validation.bundle.duplicate", { id }), loc: atLeaf(`items.${index}.itemId`) });
              ids.add(id);
            });
          }
        } else if (type === "xp") {
          if (leaf.unit !== "points" && leaf.unit !== "levels") {
            push({ severity: "error", code: "count.invalid", message: message(site, "validation.invalidXPUnit"), loc: atLeaf("unit") });
          }
          if (!isPositiveInt(leaf.amount)) push({ severity: "error", code: "count.invalid", message: message(site, "validation.enterAPositiveIntegerForTheAmountOf", { p0: label }), loc: atLeaf("amount") });
        } else if (type === "command") {
          if (typeof leaf.command !== "string" || !isCommandText(leaf.command)) {
            push({ severity: "error", code: "reward.command", message: message(site, "validation.rewardCommandsMustContain1512CharactersAnd"), loc: atLeaf("command") });
          }
          if (typeof leaf.textKey !== "string" || !isLangKey(leaf.textKey)) {
            push({ severity: "error", code: "id.syntax", message: message(site, "validation.aCommandRewardRequiresAValidDisplayText"), loc: atLeaf("textKey") });
          }
          if (typeof leaf.icon === "string" && leaf.icon) considerIcon(site, leaf.icon, ctx, atLeaf("icon"), push);
          push({ severity: "warning", code: "reward.command", message: message(site, "validation.questP0RunsARewardCommandAsThe", { p0: quest.id }), loc: atLeaf("command") });
        } else if (type === "scoreboard") {
          if (typeof leaf.objective !== "string" || !isObjectiveText(leaf.objective)) {
            push({ severity: "error", code: "id.syntax", message: message(site, "validation.scoreboardObjectivesMustContain132CharactersAnd"), loc: atLeaf("objective") });
          }
          if (!Number.isInteger(leaf.amount) || !leaf.amount || Math.abs(leaf.amount as number) > 2147483647) {
            push({ severity: "error", code: "count.invalid", message: message(site, "validation.scoreRewardAmount", { p0: label }), loc: atLeaf("amount") });
          }
          if (typeof leaf.icon === "string" && leaf.icon) considerIcon(site, leaf.icon, ctx, atLeaf("icon"), push);
        } else if (type === "loot_table") {
          if (typeof leaf.table !== "string" || !isLootTablePath(leaf.table)) {
            push({ severity: "error", code: "id.syntax", message: message(site, "validation.invalidLootTablePathP0", { p0: String(leaf.table ?? "") }), loc: atLeaf("table") });
          }
          if (typeof leaf.icon === "string" && leaf.icon) considerIcon(site, leaf.icon, ctx, atLeaf("icon"), push);
        } else {
          push({ severity: "error", code: "type.unknown", message: message(site, "validation.unsupportedNestedRewardTypeP0", { p0: String(type) }), loc: { ...qloc, field: baseField } });
        }
      };
      for (const [index, reward] of quest.rewards.entries()) {
        const base = `rewards.${index}`;
        const at = (field: string) => ({ ...qloc, field: `${base}.${field}` });
        if (reward.type === "random") {
          if (!Array.isArray(reward.pool) || reward.pool.length < 1 || reward.pool.length > 8) {
            push({ severity: "error", code: "reward.pool", message: message(site, "validation.randomRewardPoolsMustContain18Entries"), loc: at("pool") });
          } else {
            let totalWeight = 0;
            reward.pool.forEach((entry, j) => {
              if (!isPositiveInt(entry.weight)) {
                push({ severity: "error", code: "count.invalid", message: message(site, "validation.theWeightOfRandomRewardP0MustBe", { p0: j + 1 }), loc: at(`pool.${j}.weight`) });
              } else {
                if (entry.weight > MAX_POOL_WEIGHT) push({ severity: "error", code: "reward.weight",
                  message: message(site, "ui.integerBounds", { min: 1, max: MAX_POOL_WEIGHT }), loc: at(`pool.${j}.weight`) });
                totalWeight += entry.weight;
                if (!Number.isSafeInteger(totalWeight)) {
                  push({ severity: "error", code: "count.invalid", message: message(site, "validation.theTotalRewardWeightExceedsTheSafeInteger"), loc: at("pool") });
                }
              }
              validateLeafReward(entry.reward as unknown as Record<string, unknown>, `${base}.pool.${j}.reward`, `${reward.id}[${j}]`);
            });
          }
          if (reward.icon) considerIcon(site, reward.icon, ctx, at("icon"), push);
        } else if (reward.type === "choice") {
          if (!Array.isArray(reward.options) || reward.options.length < 2 || reward.options.length > 4) {
            push({ severity: "error", code: "reward.choice", message: message(site, "validation.choiceRewardsMustContain24Options"), loc: at("options") });
          } else {
            const bundles = new Set<string>();
            reward.options.forEach((entry, j) => {
              validateLeafReward(entry as unknown as Record<string, unknown>, `${base}.options.${j}`, `${reward.id}[${j}]`);
              if (entry.type === "bundle" && Array.isArray(entry.items)) {
                // Compare what players receive, in grant order, independent of display keys and rarity.
                const signature = JSON.stringify(entry.items.map(item => [item?.itemId, item?.count]));
                if (bundles.has(signature)) push({ severity: "warning", code: "reward.bundle.choice",
                  message: message(site, "validation.bundle.choice"), loc: at(`options.${j}.items`) });
                bundles.add(signature);
              }
            });
          }
          if (reward.icon) considerIcon(site, reward.icon, ctx, at("icon"), push);
        } else if (reward.type === "item" || reward.type === "xp" || reward.type === "scoreboard" || reward.type === "command" || reward.type === "loot_table") {
          validateLeafReward(reward as unknown as Record<string, unknown>, base, reward.id);
        } else {
          push({ severity: "error", code: "type.unknown", message: message(site, "validation.unknownRewardTypeP0", { p0: (reward as { type: string }).type }), loc: qloc });
        }
      }
      if (!Number.isInteger(quest.x) || !Number.isInteger(quest.y)) {
        push({ severity: "error", code: "layout.bounds", message: message(site, "validation.questP0MustUseIntegerCoordinates", { p0: quest.id }), loc: { ...qloc, field: Number.isInteger(quest.x) ? "y" : "x" } });
      } else if (ctx.skin.id !== "journal" && page && !inPageSafeArea(quest, page)) {
        push({ severity: "error", code: "layout.margin", message: message(site, "validation.theFrameOfQuestP0ExtendsBeyondThe", { p0: quest.id, p1: page.width, p2: page.height }), loc: qloc });
      }
      for (const [index, link] of (quest.links ?? []).entries()) {
        const target = campaign.chapters.find(entry => entry.id === link.chapterId);
        const targetPage = target?.pages.find(entry => entry.id === link.pageId);
        const at = { ...loc, chapterId: link.chapterId, pageId: link.pageId, questId: quest.id };
        if (!target || !targetPage) {
          push({ severity: "error", code: "link.orphan", message: message(site, "validation.link.orphan", { id: quest.id, page: `${link.chapterId}/${link.pageId}` }), loc: qloc });
          continue;
        }
        if (isAt(quest, link.chapterId, link.pageId) || quest.links!.findIndex(other => isAt(other, link.chapterId, link.pageId)) !== index) {
          push({ severity: "error", code: "link.duplicate", message: message(site, "validation.link.duplicate", { id: quest.id, page: `${link.chapterId}/${link.pageId}` }), loc: at });
        }
        if (!Number.isInteger(link.x) || !Number.isInteger(link.y)) {
          push({ severity: "error", code: "layout.bounds", message: message(site, "validation.questP0MustUseIntegerCoordinates", { p0: quest.id }), loc: at });
        } else if (ctx.skin.id !== "journal" && !inPageSafeArea(linkedNode(quest, link), targetPage)) {
          push({ severity: "error", code: "layout.margin", message: message(site, "validation.theFrameOfQuestP0ExtendsBeyondThe", { p0: quest.id, p1: targetPage.width, p2: targetPage.height }), loc: at });
        }
        if (link.hideUntilOriginal && target.requires && "quests" in target.requires && requiredQuests(campaign).chapters.get(target.id)?.has(quest.id)) {
          push({ severity: "info", code: "link.alwaysDone", message: message(site, "validation.link.alwaysDone", { id: quest.id }), loc: at });
        }
      }
      if (QUEST_STATES.some((state) => !resolveFrame(ctx.skin.id, questShape(quest), state))) {
        push({ severity: "error", code: "texture.unknown", message: message(site, "validation.theCurrentSkinHasNoFrameForShape", { p0: questShape(quest) }), loc: qloc });
      }
      considerIcon(site, quest.icon, ctx, { ...qloc, field: "icon" }, push);
      for (const icon of quest.iconIds ?? []) considerIcon(site, icon, ctx, { ...qloc, field: "icon" }, push);
      if (FONT_FALLBACK_MARKS.test(ctx.lang.en_US?.[quest.titleKey] ?? "")) {
        push({ severity: "warning", code: "font.fallback", message: message(site, "validation.fontFallback"),
          loc: { ...qloc, field: "titleKey" } });
      }
      for (const key of [quest.titleKey, quest.descriptionKey]) {
        if (!bountyDetails && !key.startsWith(`tzgq.campaign.${campaign.id}.`)) {
          push({ severity: "error", code: "id.syntax", message: message(site, "validation.textKeyP0MustStartWithTheCampaign", { p0: key }), loc: qloc });
        }
      }
      if (quest.repeatable !== undefined) {
        const sec = quest.repeatable.cooldownSec;
        if (!Number.isSafeInteger(sec) || sec < 1 || sec > MAX_COOLDOWN_SEC) {
          push({
            severity: "error",
            code: "repeatable.cooldown",
            message: message(site, "validation.enterAWholeNumberFrom1ToP0", { p0: MAX_COOLDOWN_SEC, p1: quest.id }),
            loc: { ...qloc, field: "repeatable" },
          });
        }
      }
      if (quest.autoClaim && quest.excludeFromClaimAll) {
        push({ severity: "info", code: "autoclaim.excluded", loc: { ...qloc, field: "excludeFromClaimAll" },
          message: message(site, "validation.autoClaimExcluded") });
      }
      if (quest.autoClaim && quest.rewards.length === 0) {
        push({
          severity: "warning",
          code: "autoclaim.empty",
          message: message(site, "validation.questP0HasAutomaticClaimingEnabledButHas", { p0: quest.id }),
          loc: { ...qloc, field: "autoClaim" },
        });
      }
    }

    for (const chapter of campaign.chapters) {
      for (const [pageIndex, page] of chapter.pages.entries()) {
        const ploc = { campaignId: campaign.id, chapterId: chapter.id, pageId: page.id };
        const onPage = pageNodes(campaign, chapter.id, page.id);
        const edges = pageEdges(config, campaign.id, chapter.id, page.id);
        const title = namedPageKey(page, ctx.lang);
        if (title && FONT_FALLBACK_MARKS.test(ctx.lang.en_US?.[title] ?? "")) {
          push({ severity: "warning", code: "font.fallback", message: message(site, "validation.fontFallback"),
            loc: { ...ploc, field: "titleKey" } });
        }
        if (title) for (const locale of Object.keys(ctx.lang)) {
          const chapterName = resolveProjectText(ctx.lang, locale, chapter.titleKey).value.trim();
          const pageName = resolveProjectText(ctx.lang, locale, title).value.trim();
          if (`${chapterName} · ${pageName}`.length > 255) {
            push({ severity: "warning", code: "page.title.too_long", message: message(site, "validation.pageTitleTooLong", { locale }),
              loc: { ...ploc, field: "titleKey" } });
            break;
          }
        }
        if (page.skipWhenEmpty && page.visibilityMode !== "lookahead" && !onPage.some(q => q.visibility === "hidden" || q.link?.hideUntilOriginal)) {
          push({ severity: "info", code: "page.skipUnused", message: message(site, "ui.page.skipUnused"),
            loc: { ...ploc, field: "skipWhenEmpty" } });
        }
        const drawn = visibleEdges(edges, onPage);
        for (const quest of onPage) {
          if (quest.deps.length && quest.deps.every(id => onPage.some(q => q.id === id) &&
              edges.some(e => e.from === id && e.to === quest.id && !e.decorative && edgeHidden(e, quest)))) {
            push({ severity: "info", code: "edge.allHidden", message: message(site, "validation.edge.allHidden"),
              loc: { ...ploc, questId: quest.id, field: "deps" } });
          }
        }
        // Journal rows can paginate, but flow nodes share one container per page.
        if (ctx.skin.id === "journal" && config.journalFlowchart !== false) {
          const slots = containerSlots(onPage.length, !!config.bounties?.length, detailSlots);
          if (slots > CONTAINER_SLOTS) push({ severity: "error", code: "budget.slots",
            message: message(site, "validation.chapterP0PageP1RequiresP2ContainerSlots", { p0: chapter.id, p1: page.id, p2: slots }) + wideNote(slots), loc: ploc });
        }
        if (ctx.skin.id !== "journal") {
          const bounds = pageContentBounds(onPage, drawn, ctx.edgeWidth ?? STROKE);
          const guide = visibleCanvasGuide(book.target, ctx.skin.id, page);
          if (bounds && book.target.kind === "full") {
            // The page stays in the middle of the screen, so the farther side decides.
            const farthest = Math.max(page.width / 2 - bounds.left, bounds.right - page.width / 2);
            const guides = fullGuides(ctx.skin.id);
            const desktop = Math.ceil(farthest - guides.desktop.width / 2), phone = Math.ceil(farthest - guides.phone.width / 2);
            if (desktop > 0) push({ severity: "warning", code: "layout.canvas", loc: ploc,
              message: message(site, "validation.fullDesktopWidth", { page: chapter.id + "/" + page.id, width: guides.desktop.width, amount: desktop }) });
            else if (phone > 0) push({ severity: "info", code: "layout.fullPhone", loc: ploc,
              message: message(site, "validation.fullPhoneWidth", { page: chapter.id + "/" + page.id, width: guides.phone.width, amount: phone }) });
          } else if (bounds) {
            const inset = pageInset(canvas, page);
            const excess = bounds.right + inset.x - canvas.width;
            if (book.target.kind === "phone" && excess > 0) {
              push({ severity: "error", code: "layout.phoneWidth",
                message: message(site, "validation.pageP0P1IsP2GUIUnitsWide", { p0: chapter.id, p1: page.id, p2: bounds.right - bounds.left, p3: excess }),
                loc: { ...ploc, field: "width" },
              });
            }
            if (book.target.kind !== "desktop") {
              const outside = [[message(site, "validation.left"), -bounds.left - inset.x], [message(site, "validation.top"), -bounds.top - inset.y]] as const;
              const labels = outside.filter(([, amount]) => amount > 0).map(([side, amount]) => message(site, "validation.sideDistance", { side, amount: amount }));
              if (labels.length) push({ severity: "warning", code: "layout.target",
                message: message(site, "validation.targetBounds", { page: chapter.id + "/" + page.id, size: canvas.width + "×" + canvas.height, labels: labels.join(message(site, "validation.separator")) }),
                loc: ploc,
              });
            }
            const past = [[message(site, "validation.right"), bounds.right - (guide.x + guide.width)], [message(site, "validation.bottom"), bounds.bottom - (guide.y + guide.height)]] as const;
            const pastLabels = past.filter(([, amount]) => amount > 0).map(([side, amount]) => message(site, "validation.sideDistance", { side, amount: Math.ceil(amount) }));
            if (pastLabels.length && book.target.kind !== "phone") push({ severity: "warning", code: "layout.canvas",
              message: message(site, "validation.visibleBounds", { page: chapter.id + "/" + page.id, size: guide.width + "×" + guide.height, labels: pastLabels.join(message(site, "validation.separator")) }),
              loc: ploc,
            });
          }
          for (let i = 0; i < onPage.length; i++) {
            for (let j = i + 1; j < onPage.length; j++) {
              if (boxesOverlap(onPage[i], onPage[j])) {
                push({ severity: "error", code: "layout.overlap", message: message(site, "validation.p0OverlapsP1", { p0: onPage[i].id, p1: onPage[j].id }), loc: { ...ploc, questId: onPage[i].id } });
              }
            }
          }
          if (onPage.length > NODE_BUDGET) {
            push({ severity: "warning", code: "budget.nodes", message: message(site, "validation.pageP0HasP1NodesExceedingTheLimit", { p0: page.id, p1: onPage.length, p2: NODE_BUDGET }), loc: ploc });
          }
          if (drawn.length > EDGE_BUDGET) {
            push({ severity: "warning", code: "budget.edges", message: message(site, "validation.pageP0HasP1EdgesExceedingTheLimit", { p0: page.id, p1: drawn.length, p2: EDGE_BUDGET }), loc: ploc });
          }
          const chrome = 4 + (pageIndex > 0 ? 1 : 0) + (pageIndex < chapter.pages.length - 1 ? 1 : 0);
          const actionSlots = sidebarEntries(campaign.chapters, campaign.chapterGroups).length + onPage.length + chrome;
          const slotCount = containerSlots(actionSlots + drawn.length, !!config.bounties?.length, detailSlots);
          if (slotCount > CONTAINER_SLOTS) {
            push({ severity: "error", code: "budget.slots", message: message(site, "validation.chapterP0PageP1RequiresP2ContainerSlots", { p0: chapter.id, p1: page.id, p2: slotCount }) + wideNote(slotCount), loc: ploc });
          }
          if (actionSlots > BUTTON_WARN) {
            push({ severity: "warning", code: "budget.buttons", message: message(site, "validation.pageP0HasManyButtonsCheckTheLimit", { p0: page.id }), loc: ploc });
          }
        }
        const seen = new Set<string>();
        edges.forEach((edge, index) => {
          const eloc = { ...ploc, edgeIndex: index };
          const key = `${edge.from}->${edge.to}`;
          if (edge.from === edge.to) push({ severity: "error", code: "edge.illegal", message: message(site, "validation.anEdgeConnectsANodeToItself"), loc: eloc });
          if (seen.has(key)) push({ severity: "error", code: "edge.illegal", message: message(site, "validation.duplicateEdgeP0", { p0: key }), loc: eloc });
          seen.add(key);
          const from = onPage.find((quest) => quest.id === edge.from);
          const to = onPage.find((quest) => quest.id === edge.to);
          if (edge.hidden && edge.decorative) push({ severity: "error", code: "edge.flags", message: message(site, "validation.edge.flags"), loc: eloc });
          if (edge.decorative && to?.deps.includes(edge.from)) push({ severity: "error", code: "edge.dependency", message: message(site, "validation.edge.dependency"), loc: eloc });
          if (!from || !to) push({ severity: edge.decorative ? "warning" : "error", code: "edge.illegal", message: message(site, "validation.anEndpointOfEdgeP0IsMissingFrom", { p0: key }), loc: eloc });
          for (const point of edge.waypoints ?? []) {
            if (!Number.isInteger(point.x) || !Number.isInteger(point.y)) {
              push({ severity: "error", code: "edge.illegal", message: message(site, "validation.waypointsMustUseIntegerCoordinates"), loc: eloc });
            } else if (point.x < 0 || point.y < 0 || point.x > page.width || point.y > page.height) {
              push({ severity: "warning", code: "layout.bounds", message: message(site, "validation.aWaypointFallsOutsideTheP0P1Page", { p0: page.width, p1: page.height }), loc: eloc });
            }
          }
        });
        if (page.edges) {
          const auto = samePageDepEdges(config, campaign.id, chapter.id, page.id);
          const left = edges.filter(edge => !edge.decorative).map((edge) => `${edge.from}->${edge.to}`).sort().join("|");
          const right = auto.map((edge) => `${edge.from}->${edge.to}`).sort().join("|");
          if (left !== right) {
            push({ severity: "warning", code: "edge.diverge", message: message(site, "validation.edgesOnPageP0DoNotMatchIts", { p0: page.id }), loc: ploc });
          }
        }
      }
    }
  }

  const keys = referencedKeys(config, ctx.lang);
  if (!bountyDetails) keys.push(...(config.stations ?? []).map(station => station.titleKey));
  if (!bountyDetails && Object.values(ctx.lang).some(strings => strings["pack.name"]?.trim())) keys.push("pack.name");
  if (!bountyDetails) translationIssues(config, ctx).forEach(push);
  const descriptionKeys = multilineKeys(config);
  for (const key of keys) {
    const base = resolveProjectText(ctx.lang, "en_US", key);
    if (!base.source && bundleNames.has(key)) {
      push({ severity: "error", code: "reward.bundle.name", message: message(site, "validation.bundle.name"), loc: bundleNames.get(key) });
      continue;
    }
    // An empty generated condition label uses the game's default text.
    if (isConditionTextKey(key) && !Object.values(ctx.lang).some(strings => strings[key]?.trim())) continue;
    if (!base.source) {
      push({ severity: "error", code: "lang.missing", message: message(site, "validation.baseline", { key }) });
    }
    for (const [locale, strings] of Object.entries(ctx.lang)) {
      const value = strings[key];
      if (!value) continue;
      if (value.trim() && base.source && !samePlaceholders(base.value, value)) {
        push({ severity: "error", code: "lang.placeholder", message: message(site, "validation.placeholderLocale", { key, locale }) });
      }
      if (value.includes("\\n")) {
        push({ severity: "error", code: "lang.escape", message: message(site, "validation.literalEscape", { key, locale }) });
      }
      if (!descriptionKeys.has(key) && /[\r\n]/.test(value)) {
        push({ severity: "error", code: "lang.newline", message: message(site, "validation.theP0TextForP1CannotContainLine", { p0: locale, p1: key }) });
      }
    }
  }
  if (ctx.iconSequenceCounts) {
    for (const [key, count] of ctx.iconSequenceCounts) {
      if (count > MAX_SEQUENCE_FRAMES) {
        push({
          severity: "warning",
          code: "icon.sequenceLimit",
          message: message(site, "validation.iconSequenceP0HasP1FramesTheLimit", { p0: key, p1: count, p2: MAX_SEQUENCE_FRAMES }),
        });
      }
    }
  }
  const boards = config.bounties ?? [];
  const ids = new Set(config.campaigns.flatMap(campaign => campaign.quests.map(quest => quest.id)));
  const chapters = new Set(config.campaigns.flatMap(campaign => campaign.chapters.map(chapter => chapter.id)));
  // Generated texts and controls are named by bounty ID, so it is unique across boards.
  const repeated = dupes(boards.flatMap(board => board.pools.flatMap(pool => pool.bounties.map(entry => entry.id))));
  const boardIssue = (severity: Issue["severity"], code: string, text: string) => issues.push({ severity, code: `bounty.${code}`, message: text });
  if (boards.length > BOARD_LIMIT) boardIssue("error", "boards", message(site, "validation.boardLimit", { n: BOARD_LIMIT }));
  for (const id of dupes(boards.map(board => board.id))) boardIssue("error", "board_id", message(site, "validation.duplicateBoard", { id }));
  if (boards.flatMap(board => board.pools.flatMap(pool => pool.bounties)).length > BOUNTY_DETAIL_LIMIT) boardIssue("error", "limit", message(site, "validation.theBoardCanHaveUpTo64Bounties"));
  for (const id of repeated) boardIssue("error", "id", message(site, "validation.duplicateBountyIDP0", { p0: id }));
  for (const objective of dupes(boards.map(board => board.reputation?.objective ?? "tzgq_rep"))) {
    boardIssue("info", "shared_reputation", message(site, "validation.sharedReputation", { id: objective }));
  }
  for (const board of boards) {
    const push = (issue: Issue) => issues.push({ ...issue, loc: { ...issue.loc, boardId: board.id } });
    const entries = board.pools.flatMap(pool => pool.bounties);
    const error = (code: string, message: string) => push({ severity: "error", code: `bounty.${code}`, message });
    const warn = (code: string, message: string) => push({ severity: "warning", code: `bounty.${code}`, message });
    const parsed = bountyBoardSchema.safeParse(board);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) error("schema", `${issue.path.join(".") || "bounty"} · ${issue.message}`);
    }
    if (board.maxActive > board.slots) error("active", message(site, "validation.theActiveBountyLimitCannotExceedTheInitial"));
    if (boardSlots(board) > BOUNTY_SLOT_LIMIT) warn("slots", message(site, "validation.theBoardCanHaveUpTo8Slots", { n: boardSlots(board), max: BOUNTY_SLOT_LIMIT }));
    if (!board.pools.length) error("pools", message(site, "validation.addAtLeastOneBountyPool"));
    for (const id of dupes(board.pools.map(pool => pool.id))) error("pool_id", message(site, "validation.duplicateBountyPoolIDP0", { p0: id }));
    if (board.unlock && ("questId" in board.unlock ? !ids.has(board.unlock.questId) : !chapters.has(board.unlock.chapterId))) {
      error("unlock", message(site, "validation.theBountyBoardUnlockTargetDoesNotExist"));
    }
    for (const pool of board.pools) {
      if (pool.requires?.questId && !ids.has(pool.requires.questId)) error("pool_unlock", message(site, "validation.bountyPoolP0RequiresAQuestThatDoes", { p0: pool.id }));
      for (const entry of pool.bounties) {
        if (entry.requires && !ids.has(entry.requires.questId)) {
          push({ severity: "error", code: "bounty.offer_unlock", loc: { questId: entry.id },
            message: message(site, "validation.bountyP0RequiresAQuestThatDoes", { p0: entry.id }) });
        }
      }
      if (pool.bounties.length < board.slots) warn("pool_size", message(site, "validation.bountyPoolP0HasFewerBountiesThanThe", { p0: pool.id }));
    }
    if (board.pools.length && !board.pools.some(pool => !pool.requires?.questId && !pool.requires?.reputation && pool.bounties.some(entry => !entry.requires))) {
      warn("pool_initial", message(site, "validation.noBountyPoolIsAvailableAtTheStart"));
    }
    const cost = board.reroll?.cost;
    if (cost && ("count" in cost ? cost.count : cost.amount) === 0) warn("reroll_cost", message(site, "validation.refreshingBountiesCostsNothing"));
    if (board.reputation?.unlocks.length && !entries.some(entry => entry.reputation > 0)) {
      warn("reputation", message(site, "validation.reputationUnlocksAreConfiguredButNoBountyGrants"));
    }
    considerIcon(site, board.icon, ctx, { field: "bounty.icon" }, push);
    // Validate shared condition, reward, language and icon rules with the normal quest path.
    const questIssues = validateProject({
      schemaVersion: 2, ...(config.stations ? { stations: config.stations } : {}), campaigns: [{
        id: "bounty", titleKey: board.titleKey, progressMode: "solo",
        chapters: [{ id: "bounty", titleKey: board.titleKey, icon: board.icon, order: 1,
          pages: [{ id: "bounty", width: 512, height: 512 }] }],
        quests: entries.map((entry, i) => ({ ...bountyQuest(entry), ...(entry.failToast ? { failToast: entry.failToast } : {}), x: 32 + i % 8 * 57, y: 32 + Math.floor(i / 8) * 57 })),
      }],
    }, { ...ctx, bookTarget: { kind: "desktop" }, progressModeLocked: false }, true);
    if (signBoard(ctx.skin.id) || cardBoard(ctx.skin.id)) {
      const book = projectBook(config.campaigns, ctx.bookTarget, ctx.skin.id);
      const { text, font } = cardBoard(ctx.skin.id) ? { text: { width: cardLayout(book.width).nameWidth }, font: 1 }
        : signLayout(book.width, bookSize(book).height - CANVAS_Y - 7, 8);
      for (const entry of entries) if (Object.values(ctx.lang).some(strings => textWidth((strings?.[entry.titleKey] ?? "").replace(/§./g, "")) * font > text.width)) {
        push({ severity: "info", code: "bounty.name_width", loc: { questId: entry.id }, message: message(site, "validation.bountyNameWidth") });
      }
    }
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
    "collect", "kill", "tame", "breed", "break_block", "place_block", "interact_entity", "use_item",
    "reach_dimension", "reach_biome", "nearby_block", "nearby_energy", "build_structure", "active_multiblock", "enchanted_item", "reach_height", "enter_structure", "reach_area", "has_tag", "scoreboard", "script_event", "checkmark",
  ].includes(type);
}

function considerIcon(
  site: SiteLocale,
  icon: string,
  { skin, missingIconSeverity }: ValidateContext,
  loc: Issue["loc"],
  push: (issue: Issue) => void,
) {
  if (icon.includes(":")) {
    if (!skin.vanilla.has(icon) && !skin.icons.has(icon)) {
      push({ severity: "warning", code: "texture.vanilla", message: message(site, "validation.vanillaIDP0IsMissingFromTheIcon", { p0: icon }), loc });
    }
    return;
  }
  if (!skin.icons.has(icon)) {
    push({ severity: missingIconSeverity ?? "error", code: "texture.unknown", message: message(site, loc?.questId ? "validation.questIcon" : "validation.chapterIcon", { id: loc?.questId || loc?.chapterId, icon }), loc });
  }
}

function referencedKeys(config: QuestConfig, lang: LangPack): string[] {
  const keys: string[] = [];
  for (const campaign of config.campaigns) {
    keys.push(campaign.titleKey);
    for (const chapter of campaign.chapters) {
      keys.push(chapter.titleKey);
      for (const page of chapter.pages) {
        const key = namedPageKey(page, lang);
        if (key) keys.push(key);
      }
    }
    for (const group of campaign.chapterGroups ?? []) keys.push(group.titleKey);
    for (const quest of campaign.quests) {
      keys.push(quest.titleKey, quest.descriptionKey);
      // Bounties are checked as quests, and have a second toast.
      const { toast, failToast }: { toast?: QuestToast; failToast?: QuestToast } = quest;
      for (const key of [toast?.headingKey, toast?.nameKey, failToast?.headingKey, failToast?.nameKey]) if (key) keys.push(key);
      for (const condition of quest.conditions) if (condition.textKey) keys.push(condition.textKey);
      keys.push(...recipeTextKeys(quest), ...structureTextKeys(quest));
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

/** `owner` names the quest or the entry of a guide in the messages. */
function recipeIssues(config: QuestConfig, ctx: ValidateContext, recipes: readonly Recipe[], owner: string, prefix: string, locOf: (index: number) => Issue["loc"]): Issue[] {
  const site = ctx.siteLocale ?? "zh_CN", issues: Issue[] = [];
  for (const [index, recipe] of recipes.entries()) {
    const loc = locOf(index), n = index + 1;
    const wrong = (code: string, args: Record<string, unknown> = {}) => issues.push({ severity: "error", code: "recipe." + code, message: message(site, prefix + code, { id: owner, n, ...args }), loc });
    if (recipe.station === "custom" && !config.stations?.some(station => station.id === recipe.stationId)) {
      wrong("station");
      continue;
    }
    const missing = missingCells(recipe, config.stations);
    if (missing.some(slot => slot !== "output")) wrong("input");
    if (missing.includes("output")) wrong("output");
    const ways = recipeWays(recipe).length;
    if (ways > RECIPE_WAY_LIMIT) wrong("ways", { count: ways, max: RECIPE_WAY_LIMIT });
    for (const cell of recipeCells(recipe)) {
      if (cell.items.length > RECIPE_CELL_LIMIT) wrong("items", { count: cell.items.length, max: RECIPE_CELL_LIMIT });
      const { itemId } = cell.items[0];
      // The result is only drawn, so it needs no name. In a guide the game names all items by itself.
      if (!config.guide && cell !== recipe.output && !recipe.moreOutputs?.includes(cell) && !cell.textKey && !detailName(itemId, "item", ctx.itemNames)) issues.push({ severity: "warning", code: "detail.name",
        message: message(site, "validation.questP0HasNoDisplayNameForP1", { p0: owner, p1: itemId }), loc });
    }
  }
  return issues;
}

/** The station window keeps to these limits, so only a file edited by hand breaks them. */
function stationIssues(config: QuestConfig, ctx: ValidateContext, site: SiteLocale): Issue[] {
  const stations = config.stations ?? [];
  const loc = { field: "stations" };
  const issues: Issue[] = dupes(stations.map(station => station.id)).map(id =>
    ({ severity: "error", code: "id.duplicate", message: message(site, "validation.station.duplicate", { id }), loc }));
  if (stations.length > STATION_LIMIT) issues.push({ severity: "error", code: "station.limit", message: message(site, "validation.station.limit", { count: stations.length, max: STATION_LIMIT }), loc });
  for (const station of stations) {
    const name = resolveProjectText(ctx.lang, site, station.titleKey).value || station.id;
    const { inputs, outputs, parts, size: [width, height] } = station;
    const tanks = station.tanks ?? [];
    if (!inputs.length && !tanks.some(tank => !tank.output) || !outputs.length && !tanks.some(tank => tank.output)) issues.push({ severity: "error", code: "station.slots", message: message(site, "validation.station.slots", { name }), loc });
    for (const [key, list, max] of [["ui.station.inputs", inputs, STATION_INPUT_LIMIT], ["ui.station.outputs", outputs, STATION_OUTPUT_LIMIT], ["ui.station.parts", parts, STATION_PART_LIMIT], ["ui.station.tanks", tanks, STATION_TANK_LIMIT]] as const) {
      if (list.length > max) issues.push({ severity: "error", code: "station.count", message: message(site, "validation.station.count", { name, what: message(site, key), count: list.length, max }), loc });
    }
    const box = contentBox(station);
    if (width > STATION_SIZE[0] || height > STATION_SIZE[1] || box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height) {
      issues.push({ severity: "error", code: "station.size", message: message(site, "validation.station.size", { name, width: STATION_SIZE[0], height: STATION_SIZE[1] }), loc });
    }
  }
  return issues;
}

function backgroundIssues(config: QuestConfig, files: ReadonlyMap<string, Uint8Array> | undefined, site: SiteLocale, canvas: boolean, block: boolean): Issue[] {
  const issues: Issue[] = [];
  const counted = new Map<Uint8Array, string[]>();
  const check = (background: Pick<BackgroundConfig, "assetId">, loc: Issue["loc"], label: string) => {
    const bytes = files?.get(background.assetId);
    if (!bytes) {
      issues.push({ severity: "error", code: "background.missing", message: message(site, "validation.p0IsMissingBackgroundImageP1", { p0: label, p1: background.assetId }), loc });
      return;
    }
    label += " · " + background.assetId;
    const problem = backgroundFileError(bytes, site);
    if (problem) issues.push({ severity: "error", code: "background.invalid", message: message(site, "validation.p0P1", { p0: label, p1: problem }), loc });
    const key = canonicalBytes(counted.keys(), bytes);
    const labels = counted.get(key);
    if (labels) labels.push(label);
    else counted.set(key, [label]);
  };
  for (const { layer, location } of backgroundReferences(config)) {
    const label = [location.campaignId ?? message(site, "validation.questBook"), location.chapterId, location.pageId,
      layer.id, layer.fileName].filter(Boolean).join("/");
    check(layer, { ...location, field: "background" }, label);
    const { fit, scroll, opacity, placement } = resolveBackground(layer);
    if (canvas && (config.canvasTransparency || block) && layer.visible !== false && opacity === 1 && scroll === "fixed" && !placement && (fit === "cover" || fit === "stretch")) {
      issues.push({ severity: "warning", code: "background.hidesGame", message: message(site, "validation.p0P1", { p0: label, p1: message(site, block ? "ui.backdrop.hidden" : "ui.glass.hidden") }), loc: { ...location, field: "background" } });
    }
  }
  for (const station of config.stations ?? []) for (const assetId of stationImages(station)) {
    check({ assetId }, { field: "stations" }, message(site, "ui.station.label", { name: station.id }));
  }
  for (const owner of recipeOwners(config)) for (const assetId of recipeImages(owner)) check({ assetId }, config.guide ? { guide: { kind: "entry", id: owner.id } } : { questId: owner.id, field: "recipes" }, owner.id);
  for (const entry of config.guide?.entries ?? []) for (const [page, { parts }] of entry.pages.entries()) for (const part of parts) {
    if (part.kind === "image") check(part, { guide: { kind: "entry", id: entry.id, page } }, entry.id);
  }
  let total = 0;
  let crossing = "";
  for (const [file, labels] of counted) {
    total += file.length;
    if (!crossing && backgroundTotalError(total, site)) crossing = labels.join(", ");
  }
  const totalError = backgroundTotalError(total, site);
  if (totalError) {
    issues.push({
      severity: "error", code: "background.total",
      message: totalError + " · " + crossing,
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

export function soundIssues(config: QuestConfig, ctx: Pick<ValidateContext, "siteLocale" | "soundFiles">): Issue[] {
  const issues: Issue[] = [];
  const add = (code: string, args: Record<string, unknown>, severity: Issue["severity"] = "error") =>
    issues.push({ severity, code, message: message(ctx.siteLocale, code, args) });
  const seen = new Set<string>();
  let total = 0;
  for (const { ref, location } of soundReferences(config, true)) {
    if (!soundRef.safeParse(ref).success) {
      add("sound.invalid", { name: location });
      continue;
    }
    if (ref.source === "vanilla" || !ref.id) continue;
    const id = ref.id;
    const asset = ref.source === "builtin" ? { name: "challenge.ogg", duration: 6.809 } : config.soundAssets?.[id];
    const name = (asset?.name ?? id) + " · " + location;
    const size = ref.source === "builtin" ? challengeSize : ctx.soundFiles?.get(id)?.length;
    if (!asset || (ctx.soundFiles && !size)) {
      add("sound.invalid", { name });
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (asset.duration > 3) add("sound.long", { name, duration: asset.duration.toFixed(2) }, "warning");
    if (!size) continue;
    if (size > soundLimit) add("error.sound.tooLarge", { name, excess: size - soundLimit });
    total += size;
    if (total > soundBudget) add("sound.total", { name, bytes: total - soundBudget });
  }
  return issues;
}
