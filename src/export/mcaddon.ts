import { applyBookRecipe } from "./bookRecipe";
import { applyBookArt } from "./bookArt";
import { isAnyOf } from "../schema/anyOf";
import { addonScript, installAddonRuntime } from "./addonRuntime";
import { chapterRequirements, requiresAllAddons } from "./chapterRequirements";
import { EDIT_SCRIPTS, packVersions } from "./packVersions";
import { pollerPlan } from "./pollers";
import { writeSounds, checkSounds, preserveLegacyCompletion } from "./sounds";
import { projectKeys, resolveProjectText } from "../schema/projectText";
import { gameLocales, languageTemplate, translatedNames, writeLanguages } from "./gameLanguages";
import { uiText } from "../i18n/messages";
import { message } from "../i18n/messages";
import { importedIconBytes, importedIconTexture, requiredMainPacks, usedImportedResources } from "./importedIcons";
import { LOTTERY_RARITIES, lotteryAnimated } from "./lottery";
import { lotteryArtSource } from "./detailUi";
import type { ImportedResources, PackReference } from "../editor/mainPack";
import { pageContentBounds } from "../editor/geometry";
import { addSidebarLanguage } from "./sidebarText";
import { addSelectedSeriesLanguage } from "./bookModals";
import { journalRaster } from "./journalRaster";
import { journalAssets, journalBaseAssets, journalLicense } from "../skin/journalAssets";
import { colorDescriptions } from "./journalLinks";
import { JOURNAL_BAR, journalBars } from "./journalBar";
import { addRelatedLanguage, RELATED_ICON, relatedSetups } from "./relatedUi";
import { relatedCode } from "../schema/related";
import type { JournalLines } from "./journalUi";
import { JOURNAL_WRAP, JOURNAL_WRAP_KEY, journalLines } from "./journal";
import { journalLang } from "../skin/journalLang";
import { GLASS_PANE, GLASS_SHELL, glassShell } from "./glass";
import { btbTexture } from "../skin/btb";
import { bookColors } from "../skin/colors";
import { TOAST_FRAME, TOAST_FRAME_METADATA, ownToastFrame, toastColor, toastFrame, type QuestToast } from "../skin/toast";
import { backdropTexture, canvasBlock } from "../skin/backdrop";
import { canvasClear, scrollThumbPart, skinParts } from "../skin/blueprint";
import { bundleIcons, isReleasePng, memberReleaseIds, nodeReleaseKey, releaseIconTexture, usedVanillaIcons } from "./releaseIcons";
import type { ItemNames } from "../editor/mainPack";
import { LEGACY_CANVAS_SLICE, canvasViewport, projectBook, type BookTarget } from "../editor/canvasFit";
import { isPng, isUploadIconId } from "../skin/uploads";
import { PANEL_TEXTURES, resolveFrame, resolveNodeHover, resolvePanelTexture, resolveStateIcon } from "../skin/frames";
import { resolveForeground, VANILLA_ICONS } from "../skin/vanilla-icons";
import { spawnEggTextures } from "../schema/conditionArt";
import JSZip from "jszip";
import { edgePolyline, raisedStates } from "../editor/edgeGeometry";
import { parseLang, type LangPack } from "../schema/lang";
import { exportedEdges } from "../schema/edges";
import { exportGate, validate, type SkinView, type ValidateContext } from "../schema/validate";
import { questShape, type QuestConfig, type Shape } from "../schema/quest";
import { ACTIVE, CLAIMABLE, clampToastMaxVisible, COMPLETE, COMPLETION_TOAST_SETTING, FRAME_PREFIX, LOCKED, SETTINGS_SCRIPT, STARTER_BOOK_SETTING, TOAST_MAX_VISIBLE_SETTING, TOAST_STYLE_SETTING, type ToastStyle } from "./contract";
import { configSource } from "./configJs";
import { btbCanvasHole, buildChestUi, CHEST_TITLE, questButtonOutsideCanvas } from "./chestUi";
import { buildIconStrip, stripKeyForReleaseId, type IconStripMeta } from "./iconSequence";
import { carouselKey, carouselMembers, questCarousel } from "../schema/anyOf";
import { BTB_SLOT_ICON_LEN, buildHudScreenUi, TOAST_DEBUG_OVERLAY, TOAST_DEFAULT_ICON, TOAST_HEADING_SUFFIX, TOAST_TITLE_KEY_PREFIX } from "./toastUi";
import { cardBoard } from "./bountyCards";
import { signAssets, signBoard } from "./bountySigns";
import { isBuiltinFluid, tankOverlay, type StationLayer } from "../schema/station";
import { FRONT, fluidTexture, imageTexture } from "./recipeUi";
import { hasBlockPictures, shownBlocks } from "../schema/questStructures";
import { cellAt, type CellSlot, layoutOf, questSlotCarousels, withoutRecipes } from "../schema/recipe";
import { exclusiveGroups } from "../schema/exclusive";
import { hasLinks, linkedNode, pageNodes } from "../schema/links";
import { CHEST_UI_WARNING_BYTES, detailLanguage } from "./detailUi";
import { addPageLanguage, namedPageKey } from "./pageTitles";
import { buildLayouts } from "./layout";
import { encodePNG } from "./png";
import { paintStation } from "./stationArt";
import { edgeTexture, edgeTextureRect, STROKE, type EdgeWidth } from "./raster";
import { clipLayer } from "./clipLayer";
import { backgroundDigest, effectiveLayers, toPageBackground } from "./background";
import { withUiLocale } from "../i18n/messages";
import { selfCheck } from "./selfCheck";
import { pngSize } from "../editor/nineSlice";
import { STATUS_BADGE_PREFIX, STATUS_BADGE_SOURCES } from "./statusBadge";
import { BOUNTY_CAMPAIGN, bountyArtConfig, bountyDetailId, bountyQuest, bountyToastId } from "../schema/bounty";
import { SEARCH_SCRIPT, searchSource } from "./questSearch";
import { codeArt } from "./codesUi";
import { addEditingTexts, EDIT_DATA_SCRIPT, PACK_WORDS, editArtSource, editDataSource, type ResourceNames } from "./ingameEditing";
import { addBountyLanguage, bountyBoardAssets, bountySource } from "./bountyUi";
import { CLIENT_BUILD } from "./loadTemplate";
import type { ExportIdentity } from "../store/progressMode";

// JSZip serializes UTC fields, including the year relative to the DOS epoch.
const ZIP_EPOCH = new Date(Date.UTC(1980, 0, 1));
const STATES = [LOCKED, ACTIVE, CLAIMABLE, COMPLETE] as const;
const EDGE_STATES = [LOCKED, ACTIVE, COMPLETE, "hover"] as const;
const SHELL = ["shell", "sidebar", "canvas", "hover"] as const;

export type PackInput = {
  siteLocale?: import("../i18n/registry").SiteLocale;
  config: QuestConfig;
  buildId?: string;
  edgeWidth?: EdgeWidth;
  bookTarget?: BookTarget;
  lang: LangPack;
  itemNames?: ItemNames;
  importedResources?: ImportedResources;
  removedResourceIds?: readonly string[];
  copyImportedTextures?: boolean;
  /** Legacy callers only. A saved project setting takes precedence. */
  includeMainPackDependencies?: boolean;
  identity: ExportIdentity;
  skin: SkinView;
  template: Map<string, Uint8Array>;
  loadFrame?: (path: string) => Promise<Uint8Array>;
  releaseIcons?: ReadonlyMap<string, Uint8Array>;
  /** Loaded editor-art index. Present only after index.json was read. */
  releaseArt?: { items: ReadonlySet<string>; texturePaths?: Readonly<Record<string, string>> };
  /** The index or a clock PNG failed to download. */
  releaseArtFailed?: boolean;
  releaseIconSequences?: ReadonlyMap<string, readonly Uint8Array[]>;
  animateIconSequences?: boolean;
  uploadedIconIds?: ReadonlySet<string>;
  uploads?: Map<string, Uint8Array>;
  confirmOverLimit?: boolean;
  grantStarterBook?: boolean;
  completionToastEnabled?: boolean;
  /** These two override the project's own settings. */
  toastStyle?: ToastStyle;
  toastMaxVisible?: number;
  /** Test packs print journal condition slot nameTags. Formal exports leave this off. */
  journalSlotDebug?: boolean;
  toastDebugOverlay?: boolean;
  lockedModes?: Record<string, "solo" | "team">;
  progressModeLocked?: boolean;
  /** Vanilla names in every game language, for the search of packs that can be edited in the game. */
  resourceNames?: ResourceNames;
  soundFiles?: ReadonlyMap<string, Uint8Array>;
  backgrounds?: ReadonlyMap<string, Uint8Array>;
  /** The isolated tutorial starts with an empty condition row. */
  tutorialPreview?: boolean;
  /** Preview only: the page on screen; other pages skip their edge images. */
  focusPage?: { campaignId: string; chapterId: string; pageId: string };
};

type OmittedQuestButton = { campaignId: string; chapterId: string; pageId: string; questId: string };

export type PackResult = { packDependencies: PackReference[]; bytes: Uint8Array; files: Map<string, Uint8Array>; omittedQuestButtons: OmittedQuestButton[]; ignoredWarnings: number; overLimit: number; iconStats: { count: number; bytes: number }; uiStats: { controls: number; total: number; graph: number; detail: number; modal: number; shared: number; warning: boolean; averageDetail: number; maxDetail: number; components: Record<string, number> } };

export async function buildPack(input: PackInput): Promise<PackResult> {
  const { files, ignoredWarnings, overLimit, uiStats, iconStats, omittedQuestButtons, packDependencies } = await buildPackFiles(input);
  return { bytes: await zipBytes(files), files, packDependencies, omittedQuestButtons, ignoredWarnings, overLimit, uiStats, iconStats };
}

function timeIconStatus(input: PackInput) {
  const day = Boolean(input.releaseIcons?.has("minecraft:clock"));
  const night = Boolean(input.releaseIcons?.has("minecraft:clock_32"));
  const listed = (name: string) => Boolean(input.releaseArt?.items.has(name));
  const dayKnownMissing = Boolean(input.releaseArt && !listed("clock"));
  const nightKnownMissing = Boolean(input.releaseArt && !listed("clock_32"));
  const downloadFailed = Boolean(input.releaseArtFailed)
    || (!input.releaseArt && (!day || !night))
    || Boolean(input.releaseArt && ((listed("clock") && !day) || (listed("clock_32") && !night)));
  return { day, night, dayKnownMissing, nightKnownMissing, downloadFailed };
}

export async function buildPackFiles(input: PackInput, forPreview = false) {
  const artConfig = bountyArtConfig(input.config);
  const boards = input.config.bounties ?? [];
  const bounty = boards.length > 0;
  const uploads = new Map([...(input.uploads ?? [])].filter(([id, bytes]) => isUploadIconId(id) && isPng(bytes)));
  const uploadedIconIds = new Set([...uploads.keys()].filter(id => !input.uploadedIconIds || input.uploadedIconIds.has(id)));
  // Ingredients need manifest dependencies but no textures or UI controls.
  const imported = usedImportedResources(artConfig.bookItem ? {
    ...artConfig, bookItem: { icon: artConfig.bookItem.icon },
  } : artConfig, input.importedResources, uploadedIconIds);
  const structures = Object.fromEntries([...imported.values()].flatMap(resource =>
    resource.kind === "structure" && resource.placement ? [[resource.id, resource.placement] as const] : []));
  const hasStructures = Object.keys(structures).length > 0;
  const itemNames = hasStructures ? { ...input.itemNames, ...Object.fromEntries([...imported].filter(([, row]) => row.kind === "structure").map(([key, row]) => [key, row.names])) } : input.itemNames;
  const needed = withoutRecipes(artConfig);
  const dependencies = artConfig.bookItem || needed !== artConfig
    ? usedImportedResources(needed, input.importedResources, uploadedIconIds) : imported;
  const packDependencies = requiredMainPacks(dependencies.values());
  const mandatory = requiresAllAddons(input.config, input.includeMainPackDependencies);
  // Each bounty is independent, so give it its own group in the same probe pass.
  const probeConfig = bounty ? { ...artConfig, campaigns: artConfig.campaigns.map(c => c.id === BOUNTY_CAMPAIGN
    ? { ...c, quests: c.quests.map(q => ({ ...q, chapterId: q.id })) } : c) } : input.config;
  const requirements = mandatory ? undefined : chapterRequirements(probeConfig, input.importedResources);
  const bountyRequirements = requirements?.[BOUNTY_CAMPAIGN];
  if (requirements) delete requirements[BOUNTY_CAMPAIGN];
  const checkChapters = !!requirements && Object.keys(requirements).length > 0;
  const checkAddons = checkChapters || !!bountyRequirements;
  const importedIcons = new Set([...imported].filter(([, resource]) => resource.icon).map(([id]) => id));
  const iconsForValidation = new Set([...input.skin.icons, ...uploads.keys(), ...importedIcons]);
  const animateSequences = input.animateIconSequences !== false;
  const iconSequenceCounts = animateSequences && input.releaseIconSequences?.size
    ? new Map([...input.releaseIconSequences].map(([id, frames]) => [stripKeyForReleaseId(id), frames.length]))
    : undefined;
  const context = {
    siteLocale: input.siteLocale,
    lang: input.lang,
    itemNames,
    includeMainPackDependencies: mandatory,
    importedResources: input.importedResources,
    requirements,
    removedResourceIds: input.removedResourceIds,
    uploadedIconIds,
    bookTarget: input.bookTarget,
    edgeWidth: input.edgeWidth,
    skin: { ...input.skin, icons: iconsForValidation, vanilla: new Set([
      ...input.skin.vanilla, ...[...(input.releaseIcons?.keys() ?? [])].filter(id => id.startsWith("minecraft:")),
    ]) },
    progressModeLocked: input.progressModeLocked,
    lockedModes: input.lockedModes,
    iconSequenceCounts,
    backgrounds: input.backgrounds,
    soundFiles: input.soundFiles,
    timeIcons: timeIconStatus(input),
  } satisfies ValidateContext;
  const issues = validate(input.config, context).filter((issue) => !forPreview || (
    // These can be drawn as they are. Without a picture there would be nothing to press to correct them.
    !["bounty.active", "bounty.unlock", "bounty.pool_unlock", "bounty.offer_unlock", "bounty.limit", "recipe.input", "recipe.output", "bounty.recipe.input", "bounty.recipe.output", "recipe.station", "bounty.recipe.station"].includes(issue.code) &&
    !["layout.margin", "layout.phoneWidth", "lang.missing", "bounty.lang.missing", "lang.escape", "bounty.lang.escape"].includes(issue.code) && !(input.tutorialPreview && issue.code === "condition.empty")
  ));
  const gate = exportGate(issues, input.confirmOverLimit === true);
  if (!gate.ok) {
    const detail = gate.reason === "confirm"
      ? `${message(input.siteLocale, "validation.limit")}\n${gate.overLimit.map((issue) => issue.message).join("\n")}`
      : issues.filter((issue) => issue.severity === "error").map((issue) => issue.message).join("\n");
    throw new Error(detail || uiText("error.mcaddon.81"));
  }
  const availableIcons = new Set([...iconsForValidation].filter((id) =>
    importedIcons.has(id) || uploads.has(id) || STATES.every((state) => input.template.has(resolveStateIcon(id, state).local.slice("template/".length))),
  ));
  if (availableIcons.size !== iconsForValidation.size) {
    const missing = validate(input.config, { ...context, skin: { ...context.skin, icons: availableIcons } })
      .filter((issue) => issue.code === "texture.unknown");
    if (missing.length) throw new Error(missing.map((issue) => issue.message).join("\n"));
  }

  const files = new Map<string, Uint8Array>();
  const bundles = artConfig.campaigns.some(c => c.quests.some(q => q.rewards.some(reward =>
    reward.type === "choice" ? reward.options.some(option => option.type === "bundle") :
      reward.type === "random" && reward.pool.some(entry => entry.reward.type === "bundle"))));
  const scores = artConfig.campaigns.some(c => c.quests.some(q => q.rewards.some(reward =>
    (reward.type === "choice" ? reward.options : reward.type === "random" ? reward.pool.map(entry => entry.reward) : [reward])
      .some(leaf => leaf.type === "scoreboard"))));
  const exclusive = input.config.campaigns.some(c => exclusiveGroups(c).size > 0);
  const links = hasLinks(input.config);
  const editing = input.config.ingameEditing === true;
  const tools = artConfig.campaigns.some(c => c.quests.some(q => q.conditions.some(entry =>
    "when" in entry && (entry.when?.held || entry.when?.onBlock))));
  const tame = artConfig.campaigns.some(c => c.quests.some(q => q.conditions.some(entry => entry.type === "tame")));
  const breed = artConfig.campaigns.some(c => c.quests.some(q => q.conditions.some(entry => entry.type === "breed")));
  const hasNearby = artConfig.campaigns.some(c => c.quests.some(q => q.conditions.some(entry => entry.type === "nearby_block")));
  const reveal = input.config.campaigns.some(c => c.quests.some(q => q.reveal));
  const journal = input.skin.id === "journal";
  const cards = cardBoard(input.skin.id) && !!input.config.bounties?.length;
  const signs = cards ? "cards" : signBoard(input.skin.id) && !!input.config.bounties?.length;
  const pictures = hasBlockPictures(input.config);
  const related = relatedSetups(input.config, input.lang);
  const skipPages = input.config.campaigns.some(c => c.chapters.some(ch => ch.pages.some(p => p.skipWhenEmpty)));
  const decorative = input.config.campaigns.some(c => c.chapters.some(ch => ch.pages.some(p => p.edges?.some(e => e.decorative))));
  const sameItem = artConfig.campaigns.some(c => c.quests.some(q => q.conditions.some(entry =>
    entry.type === "collect" && entry.sameItem && isAnyOf(entry))));
  const pollers = pollerPlan(hasNearby, hasStructures,
    artConfig.campaigns.some(c => c.quests.some(q => q.conditions.some(entry => entry.type === "nearby_energy"))),
    artConfig.campaigns.some(c => c.quests.some(q => q.conditions.some(entry => entry.type === "enchanted_item"))));
  for (const [source, bytes] of input.template) {
    const path = pollers.outputPath(source);
    if (!path) continue;
    if (path.startsWith("Quests_BP/") || path.startsWith("Quests_RP/")) {
      if (!editing && path.startsWith(EDIT_SCRIPTS)) continue;
      if (replaced(path) || (path === journalLicense && !journal)) continue;
      if (path.startsWith("Quests_BP/scripts/") && path.endsWith(".js")) {
        const script = decode(bytes);
        let output = addonScript(script, checkAddons);
        if (output.includes("@journal")) {
          output = output.replace(/^\/\/ @journal-begin\n([\s\S]*?)^\/\/ @journal-end\n/gm, journal ? "$1" : "")
            .replace(/\/\*@journal\*\/(.*?)\/\*@end\*\//g, journal ? "$1" : "");
        }
        if (output.includes("@signs")) {
          output = output.replace(/^\/\/ @signs-begin\n([\s\S]*?)^\/\/ @signs-end\n/gm, signs ? "$1" : "")
            .replace(/\/\*@signs\*\/(.*?)\/\*@end\*\//g, signs ? "$1" : "")
            .replace(/^\/\/ @cards-begin\n([\s\S]*?)^\/\/ @cards-end\n/gm, cards ? "$1" : "")
            .replace(/\/\*@cards\*\/(.*?)\/\*@end\*\//g, cards ? "$1" : "");
        }
        if (path === "Quests_BP/scripts/progress/store.js") {
          output = output.replace(/^\/\/ @reveal-begin\n([\s\S]*?)^\/\/ @reveal-end\n/gm, reveal ? "$1" : "")
            .replace(/\/\*@reveal\*\/(.*?)\/\*@end\*\//g, reveal ? "$1" : "");
        }
        // Omit the navigation hooks entirely in books without skippable pages.
        if (output.includes("@skipPages")) {
          output = output.replace(/^\/\/ @skipPages-begin\n([\s\S]*?)^\/\/ @skipPages-end\n/gm, skipPages ? "$1" : "")
            .replace(/\/\*@skipPages\*\/(.*?)\/\*@end\*\//g, skipPages ? "$1" : "");
        }
        // Omit all bundle handlers and arguments for byte-identical legacy output.
        if (output.includes("@bundle")) {
          output = output.replace(/^\/\/ @bundle-begin\n([\s\S]*?)^\/\/ @bundle-end\n/gm, bundles ? "$1" : "")
            .replace(/\/\*@bundle\*\/(.*?)\/\*@end\*\//g, bundles ? "$1" : "");
        }
        if (output.includes("@score")) {
          output = output.replace(/^\/\/ @score-begin\n([\s\S]*?)^\/\/ @score-end\n/gm, scores ? "$1" : "")
            .replace(/\/\*@score\*\/(.*?)\/\*@end\*\//g, scores ? "$1" : "");
        }
        if (output.includes("@exclusive")) output = exclusiveScript(output, exclusive);
        if (output.includes("@links")) output = linkScript(output, links);
        if (output.includes("@related")) output = relatedScript(output, related.length > 0);
        if (output.includes("@blocks")) output = blockScript(output, pictures);
        if (output.includes("@tame") || output.includes("@breed")) output = tameScript(output, tame, breed);
        if (output.includes("@tools")) output = toolScript(output, tools);
        if (output.includes("@edit")) output = editScript(output, editing);
        // Keep the legacy chest slot loop byte-identical for books without decorative edges.
        if (path === "Quests_BP/scripts/ui/chestSlots.js") {
          output = output.replace(/\/\*decor\*\/(.*?)\/\*end\*\//g, decorative ? "$1" : "");
        }
        // Keep legacy scripts byte-identical unless at least one effective condition opts in.
        if (path === "Quests_BP/scripts/conditions/index.js") {
          output = output.replace(/^\/\/ @same-begin\n([\s\S]*?)^\/\/ @same-end\n/gm, sameItem ? "$1" : "");
        }
        if (script !== output) {
          putText(files, path, output);
          continue;
        }
      }
      files.set(path, bytes);
    }
  }
  if (checkAddons && !forPreview) installAddonRuntime(files);
  if (!forPreview) {
    preserveLegacyCompletion(files, input.config);
    await writeSounds(files, input.config, input.soundFiles);
  }
  if (pollers.source) putText(files, "Quests_BP/scripts/generated/pollers.js", pollers.source);
  const built = await buildLayouts(input.config, input.lang, journal);
  const book = projectBook(input.config.campaigns, input.bookTarget, input.skin.id);
  const canvas = canvasViewport(book, input.skin.id);
  const colors = bookColors(input.config, input.skin.id);
  const required: string[] = [];
  const put = (path: string, bytes: Uint8Array) => {
    files.set(path, bytes);
    if (path.startsWith("Quests_RP/textures/tzgq/") && path.endsWith(".png")) required.push(path.slice("Quests_RP/".length));
  };
  if (journal) {
    if (!files.has(journalLicense)) throw Error(uiText("validation.journalMissing", { files: journalLicense }));
    for (const path of input.config.journalFlowchart === false ? journalBaseAssets : journalAssets) {
      const bytes = input.template.get(path);
      if (!bytes?.length || (path.endsWith(".png") && !isPng(bytes))) {
        throw Error(uiText("validation.journalMissing", { files: path }));
      }
      put(path, bytes);
    }
  }
  const toastEnabled = input.completionToastEnabled !== false;
  const chapterToastOn = input.config.campaigns.some(campaign => campaign.chapters.some(chapter => chapter.completionToast === "on"));
  const exportToastUi = toastEnabled || chapterToastOn || bounty;
  const toastStyle: ToastStyle = input.toastStyle ?? input.config.toast?.style ?? "auto";
  const toastMaxVisible = clampToastMaxVisible(input.toastMaxVisible ?? input.config.toast?.maxVisible);
  putText(files, SETTINGS_SCRIPT, `export const ${STARTER_BOOK_SETTING} = ${input.grantStarterBook !== false};\nexport const ${COMPLETION_TOAST_SETTING} = ${toastEnabled};\nexport const ${TOAST_STYLE_SETTING} = ${JSON.stringify(toastStyle)};\nexport const ${TOAST_MAX_VISIBLE_SETTING} = ${toastMaxVisible};\n` +
    (journal ? `export const JOURNAL_SLOT_DEBUG = ${input.journalSlotDebug === true};\n` : ""));
  putText(files, "Quests_BP/scripts/generated/build.js", `export const buildId = ${JSON.stringify(input.buildId ?? CLIENT_BUILD)};\n`);
  putText(files, "Quests_BP/scripts/config/quests_config.js", configSource(input.config, hasStructures ? structures : undefined, requirements, bountyRequirements, input.lang));
  putText(files, "Quests_BP/scripts/generated/layout.js", built.source);
  if (pictures) {
    const lists = artConfig.campaigns.flatMap(campaign => campaign.quests.flatMap(quest => quest.structures ? [[`${campaign.id}/${quest.id}`, shownBlocks(quest)]] : []));
    putText(files, "Quests_BP/scripts/generated/blocks.js", `export const blockSlot = ${built.pages[0].blockSlot};\nexport const blocks = ${JSON.stringify(Object.fromEntries(lists))};\n`);
  }
  putText(files, "Quests_BP/scripts/generated/chestTitles.js", `export const chestTitle = ${JSON.stringify(CHEST_TITLE)};\n`);
  const enTemplate = decode(input.template.get("Quests_RP/texts/en_US.lang"));
  const zhTemplate = decode(input.template.get("Quests_RP/texts/zh_CN.lang"));
  const offers = boards.flatMap(board => board.pools.flatMap(pool => pool.bounties));
  const bountyDetails = offers.map(entry => ({ id: bountyDetailId(entry.id), quest: bountyQuest(entry) }));
  const details = [...built.pages.flatMap(page => page.details ?? []), ...bountyDetails];
  // Resolve sparse author text before building any derived label. Never materialize
  // fallbacks in the editable project or mix generated English text into other locales.
  const keys = projectKeys(input.config, input.lang);
  const blankPageKeys = input.config.campaigns.flatMap(campaign => campaign.chapters.flatMap(chapter =>
    chapter.pages.flatMap(page => page.titleKey && !namedPageKey(page, input.lang) ? [page.titleKey] : [])));
  const authored = (locale: string) => {
    const table = { ...input.lang[locale] };
    for (const key of blankPageKeys) delete table[key];
    for (const key of keys) {
      const resolved = resolveProjectText(input.lang, locale, key);
      if (resolved.source) table[key] = resolved.value;
    }
    return table;
  };
  const detailLang = detailLanguage(details, {
    en_US: { ...parseLang(enTemplate), ...authored("en_US") },
    zh_CN: { ...parseLang(zhTemplate), ...authored("zh_CN") },
  }, itemNames, undefined, input.config.stations);
  if (checkChapters) for (const locale of ["en_US", "zh_CN"] as const) {
    detailLang[locale]["tzgq.ui.missing_addons"] = message(locale, "ui.addons.missing", { packs: "" }).trim();
  }
  addPageLanguage(detailLang, built.pages, book.width);
  addSidebarLanguage(detailLang, built.pages);
  addSelectedSeriesLanguage(detailLang, input.config, journal);
  for (const page of built.pages) {
    if (journal) {
      // Bookmarks can switch to any chapter without rebuilding the preview.
      const flow = page.flow;
      if (flow?.texture) {
        const bytes = await journalRaster(flow.page, flow.nodes, async path => {
          const sprite = input.template.get(path);
          if (!sprite) throw Error(uiText("validation.journalMissing", { files: path }));
          return sprite;
        });
        put("Quests_RP/" + flow.texture + ".png", bytes);
      }
      continue;
    }
    const campaign = input.config.campaigns.find((entry) => entry.id === page.campaignId);
    const quests = pageNodes(campaign, page.chapterId, page.pageId);
    const geometry = exportedEdges(input.config, page.campaignId, page.chapterId, page.pageId);
    if (book.target.kind !== "desktop" && book.target.kind !== "full" && page.width > canvas.width) {
      const bounds = pageContentBounds(quests, geometry, input.edgeWidth ?? STROKE);
      if (!bounds || (bounds.left >= 0 && bounds.right <= canvas.width)) page.width = canvas.width;
    }
    // A preview only shows one page: other pages get their edge positions but no images.
    const hidden = forPreview && input.focusPage !== undefined && !(input.focusPage.campaignId === page.campaignId &&
      input.focusPage.chapterId === page.chapterId && input.focusPage.pageId === page.pageId);
    const stroke = input.edgeWidth ?? STROKE;
    const lines = page.edges.map((edge, index) => ({ from: edge.from,
      points: edgePolyline(quests, geometry[index] ?? edge, input.skin.id, geometry, undefined, stroke) }));
    raisedStates(lines, stroke).forEach((states, index) => { if (states.length) page.edges[index].raised = states; });
    page.edges.forEach((edge, index) => {
      const { points } = lines[index];
      if (hidden) {
        edge.rect ??= edgeTextureRect(page.width, page.height, points, stroke);
        return;
      }
      for (const state of EDGE_STATES) {
        const texture = edgeTexture(page.width, page.height, points, state, true, stroke, state === "hover" ? undefined : colors?.edges?.[state]);
        const { x, y, width, height } = texture;
        edge.rect ??= { x, y, width, height };
        put(`Quests_RP/textures/tzgq/${edge.texture}_${state}.png`, texture.bytes);
      }
    });
  }
  const releaseTextures = new Map<string, string>();
  const iconStats = { count: 0, bytes: 0 };
  const externalTextures = new Set<string>();
  for (const [id, resource] of imported) {
    if (!resource.icon) continue;
    if (!forPreview && !input.copyImportedTextures && resource.icon.path) {
      releaseTextures.set(id, resource.icon.path);
      externalTextures.add(resource.icon.path);
    } else {
      const bytes = importedIconBytes(resource.icon.url);
      if (!bytes || !isReleasePng(bytes)) continue;
      const texture = importedIconTexture(id);
      put(`Quests_RP/${texture}.png`, bytes);
      releaseTextures.set(id, texture);
      iconStats.count++;
      iconStats.bytes += bytes.byteLength;
    }
  }
  const iconStrips = new Map<string, IconStripMeta>();
  const builtStripKeys = new Set<string>();
  for (const id of usedVanillaIcons(artConfig, uploadedIconIds)) {
    if (releaseTextures.has(id)) continue;
    const seqFrames = animateSequences ? input.releaseIconSequences?.get(id)?.filter(isPng) : undefined;
    if (seqFrames && seqFrames.length >= 2) {
      const key = stripKeyForReleaseId(id);
      const strip = buildIconStrip({
        key,
        source: "entity_variants",
        frames: seqFrames.map(bytes => ({ kind: "png", bytes })),
      });
      if (strip) {
        if (!builtStripKeys.has(key)) {
          builtStripKeys.add(key);
          put(`Quests_RP/${strip.texture}.png`, strip.png);
          iconStats.count++;
          iconStats.bytes += strip.png.byteLength;
        }
        releaseTextures.set(id, strip.texture);
        iconStrips.set(strip.texture, { texture: strip.texture, frameCount: strip.frameCount, frameSize: strip.frameSize });
        continue;
      }
    }
    const texture = releaseIconTexture(id);
    const bytes = input.releaseIcons?.get(id) ?? input.releaseIconSequences?.get(id)?.[0] ?? input.template.get(`Quests_RP/${texture}.png`);
    if (!bytes || !isReleasePng(bytes)) continue;
    put(`Quests_RP/${texture}.png`, bytes);
    releaseTextures.set(id, texture);
    iconStats.count++;
    iconStats.bytes += bytes.byteLength;
  }
  // Any-of conditions rotate through their members' art in the detail target slot.
  if (animateSequences) {
    for (const campaign of artConfig.campaigns) {
      for (const quest of campaign.quests) {
        const explicit = quest.iconIds?.length ? questCarousel(quest) : undefined;
        const carousels = [explicit, ...quest.conditions.map(carouselMembers), ...questSlotCarousels(quest)];
        for (const members of carousels) {
          if (!members || members.ids.length < 2) continue;
          const key = carouselKey(members.kind, members.ids);
          if (releaseTextures.has(key)) continue;
          const frames: Uint8Array[] = [];
          for (const id of members.ids) {
            const importedId = members.kind === "entity" ? `entity:${id}` : id;
            const importedIcon = imported.get(importedId)?.icon;
            const uploaded = members.kind === "icon" && uploadedIconIds.has(id) ? uploads.get(id) : undefined;
            const fallback = members.kind === "icon" ? input.template.get(`Quests_RP/${resolveForeground(id, false).texture}.png`) : undefined;
            const releaseIds = members.kind === "icon" ? [id, nodeReleaseKey(id) ?? id] : memberReleaseIds(members.kind, id);
            const bytes = uploaded ?? (importedIcon && importedIconBytes(importedIcon.url)) ?? releaseIds
              .map(release => input.releaseIcons?.get(release) ?? input.releaseIconSequences?.get(release)?.[0])
              .find(candidate => candidate && isPng(candidate)) ?? fallback;
            if (bytes) frames.push(bytes);
            // Slots of a recipe with several ways change together, so an empty one keeps its turn.
            else if ("slots" in members) frames.push(emptyFrame);
          }
          const strip = buildIconStrip({ key, source: "multi_target", frames: frames.map(bytes => ({ kind: "png", bytes })) });
          if (!strip) continue;
          put(`Quests_RP/${strip.texture}.png`, strip.png);
          iconStats.count++;
          iconStats.bytes += strip.png.byteLength;
          releaseTextures.set(key, strip.texture);
          iconStrips.set(strip.texture, { texture: strip.texture, frameCount: strip.frameCount, frameSize: strip.frameSize });
        }
      }
    }
  }
  const omittedQuestButtons: OmittedQuestButton[] = built.pages.flatMap(page =>
    page.placed.filter(action => questButtonOutsideCanvas(action, page, canvas)).map(action => ({
      campaignId: page.campaignId, chapterId: page.chapterId, pageId: page.pageId, questId: action.id!,
    })));
  const scrollThumb = !journal && built.pages.some(page => page.height > canvas.height);
  const parts = skinParts(input.skin.id);
  for (const { file, texture, metadata } of parts.length ? parts : scrollThumb ? [scrollThumbPart()] : []) {
    const path = `Quests_RP/${texture}`;
    const png = await input.loadFrame?.(`${file}.png`);
    if (!png || !isPng(png)) throw Error(uiText("error.mcaddon.82", { p0: file }));
    put(`${path}.png`, png);
    const source = await input.loadFrame?.(`${file}.json`).catch(() => undefined);
    if (source) put(`${path}.json`, source);
    else putText(files, `${path}.json`, `${JSON.stringify(metadata)}\n`);
  }
  const transparency = canvasClear(input.config, input.skin.id);
  const block = canvasBlock(input.config, input.skin.id);
  if (block) externalTextures.add(backdropTexture(block.texture));
  if (transparency && input.skin.id === "btb") {
    const shell = glassShell(files.get(`Quests_RP/${btbTexture("panel_bg")}.png`)!, btbCanvasHole(book));
    put(`Quests_RP/${GLASS_SHELL}.png`, shell.png);
    put(`Quests_RP/${GLASS_PANE}.png`, shell.pane);
    putText(files, `Quests_RP/${GLASS_SHELL}.json`, `${JSON.stringify(shell.metadata)}\n`);
  }
  const paths = new Map<string, string>();
  const digests = new Map<string, string>();
  const backgroundBytes = input.backgrounds ?? new Map<string, Uint8Array>();
  for (const page of built.pages) {
    if (journal) continue;
    const campaign = input.config.campaigns.find(entry => entry.id === page.campaignId);
    const chapter = campaign?.chapters.find(entry => entry.id === page.chapterId);
    const authored = chapter?.pages.find(entry => entry.id === page.pageId);
    if (!chapter) continue;
    page.backgroundLayers = [];
    for (const layer of effectiveLayers(input.config, chapter, authored)) {
      const bytes = backgroundBytes.get(layer.assetId);
      if (!layer.visible || !bytes) continue;
      const bg = toPageBackground(layer, pngSize(bytes));
      if (!clipLayer(bg, bg.scroll === "fixed" ? canvas : page, canvas).length) continue;
      const hash = digests.get(layer.assetId) ?? await backgroundDigest(bytes);
      digests.set(layer.assetId, hash);
      const assetId = paths.get(hash) ?? layer.assetId;
      if (!paths.has(hash)) {
        paths.set(hash, assetId);
        put(`Quests_RP/textures/tzgq/bg/${assetId}.png`, bytes);
      }
      page.backgroundLayers.push({ ...toPageBackground({ ...layer, assetId }, bg.pixels), id: layer.id, aboveGraph: layer.aboveGraph });
    }
  }
  const bundleArt = bundles ? bundleIcons(artConfig) : [];
  for (const id of bundleArt) {
    if (uploadedIconIds.has(id)) releaseTextures.set(id, resolveForeground(id, true).texture);
  }
  // A rolling slot binds only #texture and cannot crop a flip-book strip. Keep the
  // full animation in the idle reel and use a single frame while rolling.
  const reelFrames = new Map<string, string>();
  if (bundles && iconStrips.size) for (const icon of bundleIcons(artConfig, true)) {
    const id = nodeReleaseKey(icon);
    if (!id || reelFrames.has(id) || !iconStrips.has(releaseTextures.get(id) ?? "")) continue;
    const frame = input.releaseIconSequences?.get(id)?.find(isPng);
    if (!frame) continue;
    const texture = releaseIconTexture(id);
    put(`Quests_RP/${texture}.png`, frame);
    reelFrames.set(id, texture);
    iconStats.count++;
    iconStats.bytes += frame.byteLength;
  }
  const reelTextures = reelFrames.size ? new Map([...releaseTextures, ...reelFrames]) : releaseTextures;
  putText(files, "Quests_BP/scripts/generated/lottery.js", lotteryArtSource(artConfig.campaigns, reelTextures));
  const partTexture = (name: string) => templateTexture(input, `recipe/parts/${name}.png`);
  const shownRecipes = artConfig.campaigns.flatMap(c => c.quests.flatMap(q => q.recipes ?? []));
  const layouts = shownRecipes.map(recipe => layoutOf(recipe, input.config.stations));
  for (const picture of new Set(shownRecipes.flatMap(recipe => (recipe.fluids ?? []).flatMap(fluid => fluid?.picture ?? [])))) {
    const bytes = isBuiltinFluid(picture) ? partTexture(picture) : backgroundBytes.get(picture);
    if (bytes) put(`Quests_RP/${fluidTexture(picture)}.png`, bytes);
  }
  for (const [i, { hints = {} }] of layouts.entries()) for (const [slot, hint] of Object.entries(hints)) {
    const bytes = hint && !cellAt(shownRecipes[i], /^\d/.test(slot) ? Number(slot) : slot as CellSlot) && backgroundBytes.get(hint);
    if (bytes) put(`Quests_RP/${imageTexture(hint)}.png`, bytes);
  }
  for (const { art, custom } of new Map(layouts.map(layout => [layout.art, layout])).values()) {
    if (custom) {
      const paint = (layers?: StationLayer[]) => paintStation(custom, partTexture, id => backgroundBytes.get(id), layers);
      put(`Quests_RP/textures/tzgq/recipe/${art}.png`, paint());
      const over = tankOverlay(custom);
      if (over.length && shownRecipes.some(recipe => recipe.fluids && recipe.stationId === custom.id)) put(`Quests_RP/textures/tzgq/recipe/${art}${FRONT}.png`, paint(over));
    } else if (art) copyTexture(input, put, `recipe/${art}.png`);
  }
  if (bounty) {
    const icon = (id: string) => {
      if (uploadedIconIds.has(id)) return resolveForeground(id, true).texture;
      const release = releaseTextures.get(id) ?? releaseTextures.get(nodeReleaseKey(id) ?? "");
      return release && !release.startsWith("textures/tzgq/strips/") ? release : resolveForeground(id, uploads.has(id)).texture;
    };
    putText(files, "Quests_BP/scripts/generated/bounty.js", bountySource(boards, built.detailStart, icon, journal, built.detailSlots, signs));
    if (journal) copyTexture(input, put, "bounty/barrier.png");
    else for (const asset of signs === true ? [...bountyBoardAssets, ...signAssets] : bountyBoardAssets) copyTexture(input, put, asset);
    addBountyLanguage(boards, detailLang, itemNames, signs);
  }
  const paperText = (strings: Record<string, string>) => {
    colorDescriptions(input.config, strings);
    for (const [key, value] of Object.entries(strings)) {
      if (key.includes(".condition.")) strings[key] = value.replace(/§./g, "");
    }
    for (const { id, quest } of details) quest.rewards.forEach((reward, index) => {
      if (reward.type !== "random" || reward.animation === false) return;
      const title = `tzgq.detail.${id}.reward.${index}`;
      for (const key of [title, ...reward.pool.map((_, i) => title + ".pool." + i)]) {
        strings[key + ".paper"] = strings[key].replace(/§[ef]/gi, "");
      }
    });
  };
  // The generator uses the first slot for the target's names and grammar.
  const derive = (locale: typeof gameLocales[number], strings: Record<string, string>) => {
    const names = translatedNames(locale, itemNames);
    const translated = detailLanguage(details, { en_US: strings, zh_CN: detailLang.zh_CN }, names, locale, input.config.stations);
    if (checkChapters) translated.en_US["tzgq.ui.missing_addons"] = message(locale, "ui.addons.missing", { packs: "" }).trim();
    addPageLanguage(translated, built.pages, book.width);
    addSidebarLanguage(translated, built.pages);
    addSelectedSeriesLanguage(translated, input.config, journal);
    if (bounty) addBountyLanguage(boards, translated, names, signs);
    if (journal) {
      Object.assign(translated.en_US, journalLang(locale));
      paperText(translated.en_US);
    } else colorDescriptions(input.config, translated.en_US, false);
    addRelatedLanguage(translated.en_US, input.config, related, locale);
    return translated.en_US;
  };
  for (const locale of ["en_US", "zh_CN"] as const) {
    if (journal) {
      Object.assign(detailLang[locale], journalLang(locale));
      paperText(detailLang[locale]);
    } else colorDescriptions(input.config, detailLang[locale], false);
    addRelatedLanguage(detailLang[locale], input.config, related, locale);
  }
  // Include authored locales in tooltip sizing and wrapping. Languages with no
  // project bucket are generated after layout as in pre-migration exports.
  for (const locale of gameLocales) {
    if (!detailLang[locale] && input.lang[locale]) {
      detailLang[locale] = derive(locale, { ...languageTemplate(input.template, locale, detailLang), ...authored(locale) });
    }
  }

  let journalLineLimit: JournalLines | undefined;
  // Long journal list names get a pre-wrapped key in every language; the script
  // gives those rows a second and third line (docs/spec/journal-layout.md §3.2).
  if (journal) {
    // The project's main language (the editor language) decides how many lines a
    // row gets; other languages reuse that layout and clip when longer.
    const main = [input.siteLocale, "zh_CN", "en_US"].find(locale => locale && detailLang[locale as keyof typeof detailLang]);
    const mainTable = detailLang[main as keyof typeof detailLang] ?? {};
    const { wide, widths, limit } = longNames(input.config, mainTable);
    journalLineLimit = limit;
    for (const [key, width] of Object.entries(widths)) {
      for (const strings of Object.values(detailLang)) {
        if (strings[key] !== undefined) strings[JOURNAL_WRAP_KEY + key] = journalLines(strings[key], width);
      }
    }
    const settings = new TextDecoder().decode(files.get(SETTINGS_SCRIPT));
    putText(files, SETTINGS_SCRIPT, settings + `export const JOURNAL_WIDE = ${JSON.stringify(wide)};\n`);
  }

  const timeReady = {
    day: Boolean(input.releaseIcons?.has("minecraft:clock")),
    night: Boolean(input.releaseIcons?.has("minecraft:clock_32")),
  };
  const chestUi = buildChestUi(built.pages, new Set(uploads.keys()), detailLang, book, built.modals, built.modalStart, releaseTextures, uploadedIconIds, input.skin.id, iconStrips.size ? iconStrips : undefined, !forPreview, boards, timeReady, journalLineLimit, input.config.stations, transparency, colors, block, editing && !forPreview);
  // The preview reads the UI object directly; sizes only matter for a real export.
  const uiSource = forPreview ? "" : `${JSON.stringify(chestUi)}\n`;
  const uiStats = forPreview ? emptyUiStats() : chestUiStats(chestUi, uiSource);
  const toastIcons: Record<string, string> = {};
  const toastIds: Record<string, string> = {};
  /** The first picture of a moving icon, for the search list, which shows still pictures only. */
  const stillIcons: Record<string, string> = {};
  let toastSeq = 0;
  const ownHeadings = input.config.campaigns.some(campaign => campaign.quests.some(quest => quest.toast?.headingKey)) ||
    offers.some(offer => offer.toast?.headingKey || offer.failToast?.headingKey);
  const toastLines = (id: string, titleKey: string, heading: string, { headingKey, nameKey }: QuestToast = {}) => {
    for (const [locale, strings] of Object.entries(detailLang)) {
      // The toasts of other packs translate the own keys, so every language needs them.
      for (const key of [headingKey, nameKey]) if (key && !strings[key]?.trim()) strings[key] = resolveProjectText(input.lang, locale, key).value;
      const toastKey = `${TOAST_TITLE_KEY_PREFIX}${id}`;
      strings[toastKey] = nameKey && strings[nameKey] || (strings[titleKey] ?? detailLang.en_US[titleKey] ?? titleKey);
      if (ownHeadings) strings[toastKey + TOAST_HEADING_SUFFIX] = headingKey && strings[headingKey] || strings[`tzgq.ui.${heading}`];
    }
  };
  offers.forEach((offer, index) => {
    const id = bountyToastId(index + 1);
    toastLines(id, offer.titleKey, "bounty_complete", offer.toast);
    toastLines(id.replace(/^b/, "f"), offer.titleKey, "bounty_failed", offer.failToast);
  });
  for (const campaign of input.config.campaigns) {
    for (const quest of campaign.quests) {
      toastSeq++;
      const shortId = `q${String(toastSeq).padStart(4, "0")}`;
      const questKey = `${campaign.id}/${quest.id}`;
      toastIds[questKey] = shortId;

      toastLines(shortId, quest.titleKey, "toast_complete", quest.toast);
      // The first line stays its own when the name comes from the game.
      if (editing && ownHeadings) toastLines(shortId.replace("q", "e"), quest.titleKey, "toast_complete", quest.toast);

      const iconId = quest.icon;
      let resolved: string | undefined;
      if (uploadedIconIds.has(iconId)) {
        resolved = resolveForeground(iconId, true).texture;
      } else {
        const releaseId = nodeReleaseKey(iconId);
        const candidate = releaseTextures.get(iconId) || (releaseId && releaseTextures.get(releaseId));
        if (candidate && !candidate.startsWith("textures/tzgq/strips/")) {
          resolved = candidate;
        } else if (candidate?.startsWith("textures/tzgq/strips/")) {
          const still = !forPreview && releaseId ? input.releaseIconSequences?.get(releaseId)?.find(isPng) : undefined;
          if (still) {
            const texture = releaseIconTexture(releaseId!);
            put(`Quests_RP/${texture}.png`, still);
            stillIcons[questKey] = texture;
          }
          const egg = `${iconId}_spawn_egg`;
          resolved = VANILLA_ICONS[egg] ?? spawnEggTextures[egg] ?? TOAST_DEFAULT_ICON;
        } else {
          resolved = resolveForeground(iconId, uploads.has(iconId)).texture || TOAST_DEFAULT_ICON;
        }
      }
      let iconPath = resolved || TOAST_DEFAULT_ICON;
      if (iconPath.length > BTB_SLOT_ICON_LEN) {
        const existingPng = files.get(`Quests_RP/${iconPath}.png`) ?? input.template.get(`Quests_RP/${iconPath}.png`);
        if (existingPng) {
          const shortTex = `textures/tzgq/toast/${shortId}`;
          put(`Quests_RP/${shortTex}.png`, existingPng);
          iconPath = shortTex;
        } else {
          iconPath = TOAST_DEFAULT_ICON;
        }
      }
      toastIcons[questKey] = iconPath;
    }
  }
  putText(files, "Quests_BP/scripts/generated/toastIcons.js", `export const toastIcons = ${JSON.stringify(toastIcons, null, 2)};\nexport const toastIds = ${JSON.stringify(toastIds, null, 2)};\n`);
  const timeTextures = new Set<"day" | "night">();
  for (const campaign of artConfig.campaigns) {
    for (const quest of campaign.quests) {
      for (const condition of quest.conditions) {
        if ("when" in condition && condition.when?.time) timeTextures.add(condition.when.time);
      }
    }
  }
  for (const time of timeTextures) {
    const source = input.releaseIcons?.get(time === "day" ? "minecraft:clock" : "minecraft:clock_32");
    if (source) put(`Quests_RP/textures/tzgq/${time === "day" ? "time_day" : "time_night"}.png`, source);
  }
  if (!forPreview) putText(files, "Quests_RP/ui/chest_screen.json", uiSource);
  if (exportToastUi) {
    putText(files, "Quests_RP/ui/hud_screen.json", `${JSON.stringify(buildHudScreenUi(input.toastDebugOverlay ?? TOAST_DEBUG_OVERLAY, toastMaxVisible, bounty, { toast: input.config.toast, ownHeadings, ...(editing ? { editing: toastMaxVisible } : {}) }), null, 2)}\n`);
    if (ownToastFrame(input.config.toast)) {
      put(`Quests_RP/${TOAST_FRAME}.png`, encodePNG(toastFrame(toastColor(input.config.toast, "border"), toastColor(input.config.toast, "background")), 16, 16));
      putText(files, `Quests_RP/${TOAST_FRAME}.json`, `${JSON.stringify(TOAST_FRAME_METADATA)}\n`);
    }
  }
  putText(files, "Quests_RP/ui/_ui_defs.json", `${JSON.stringify({ ui_defs: ["ui/chest_screen.json"] }, null, 2)}\n`);
  // Both packs need their own translations for the manifest header.
  const manifestIdentity = { ...input.identity };
  if (input.lang.zh_CN["pack.name"]?.trim() || input.lang.en_US["pack.name"]?.trim()) {
    manifestIdentity.name = "pack.name";
    for (const strings of Object.values(detailLang)) {
      strings["pack.name"] = strings["pack.name"]?.trim() || input.identity.name;
    }
  }
  writeLanguages(files, input.template, detailLang, manifestIdentity.name === "pack.name", derive, input.config.bookItem?.name);
  if (!forPreview) putText(files, SEARCH_SCRIPT, searchSource(input.config, details, stillIcons,
    gameLocales.map(locale => parseLang(decode(files.get(`Quests_RP/texts/${locale}.lang`))))));
  if (editing && !forPreview) {
    putText(files, EDIT_DATA_SCRIPT, editDataSource(input.config, input.lang, input.resourceNames, itemNames) + await editArtSource(artConfig, releaseTextures, files) +
      `export const packId = ${JSON.stringify(input.identity.bpHeader)};\nexport const packName = ${JSON.stringify(input.identity.name.slice(0, 40))};\nexport const packWords = ${JSON.stringify(PACK_WORDS)};\n`);
    for (const [path, bytes] of codeArt()) put(path, bytes);
    await addEditingTexts(files);
  }
  putText(files, "Quests_BP/manifest.json", `${JSON.stringify(bpManifest(manifestIdentity, mandatory ? packDependencies : [], hasStructures, editing), null, 2)}\n`);
  putText(files, "Quests_RP/manifest.json", `${JSON.stringify(rpManifest(manifestIdentity, hasStructures, editing), null, 2)}\n`);
  putText(files, "Quests_RP/textures/item_texture.json", `${JSON.stringify(itemTexture(), null, 2)}\n`);

  const shapes = new Set<Shape>();
  const icons = new Set<string>();
  for (const id of bundleArt) if (!id.includes(":")) icons.add(id);
  for (const campaign of artConfig.campaigns) {
    for (const chapter of campaign.chapters) if (!chapter.icon.includes(":")) icons.add(chapter.icon);
    for (const quest of campaign.quests) {
      if (!journal) for (const node of [quest, ...(quest.links ?? []).map(link => linkedNode(quest, link))]) shapes.add(questShape(node));
      if (!quest.icon.includes(":")) icons.add(quest.icon);
    }
  }
  const frames = new Map<string, Uint8Array>();
  for (const shape of shapes) {
    const hover = resolveNodeHover(input.skin.id, shape).slice("template/".length);
    const hoverBytes = input.template.get(hover);
    if (!hoverBytes) throw Error(uiText("error.mcaddon.83", { p0: hover }));
    put(`Quests_RP/textures/tzgq/start_hover_${shape}.png`, hoverBytes);
    for (const state of STATES) {
      const source = resolveFrame(input.skin.id, shape, state);
      if (!source) throw new Error(uiText("error.mcaddon.84", { p0: shape, p1: state }));
      let bytes = frames.get(source);
      if (!bytes) {
        bytes = source.startsWith("template/") ? input.template.get(source.slice("template/".length)) : undefined;
        bytes ??= await input.loadFrame?.(source);
        if (!bytes || !isPng(bytes)) throw new Error(uiText("error.mcaddon.85", { p0: source }));
        frames.set(source, bytes);
      }
      put(`Quests_RP/textures/tzgq/${FRAME_PREFIX}${shape}_${state}.png`, bytes);
      if (state === LOCKED) put(`Quests_RP/textures/tzgq/start_concealed_secret_${shape}.png`, bytes);
      if (state === COMPLETE) put(`Quests_RP/textures/tzgq/${FRAME_PREFIX}${shape}_${COMPLETE}_cooldown.png`, bytes);
      if (state === ACTIVE) put(`Quests_RP/textures/tzgq/${FRAME_PREFIX}${shape}_${ACTIVE}_ready.png`, bytes);
    }
  }
  const transparent = encodePNG(new Uint8Array(4), 1, 1);
  put("Quests_RP/textures/tzgq/start_concealed_hidden.png", transparent);
  put("Quests_RP/textures/tzgq/edge_hidden.png", transparent);
  for (const icon of icons) {
    for (const state of STATES) {
      const { name } = resolveStateIcon(icon, state);
      const uploaded = uploads.get(icon);
      if (uploaded) put(`Quests_RP/textures/tzgq/${name}`, uploaded);
      else copyTexture(input, put, name);
    }
  }
  for (const part of [...SHELL, "claimable", "complete", "close"] as const) {
    const source = resolvePanelTexture(part);
    const bytes = input.template.get(source.slice("template/".length));
    if (!bytes) throw new Error(uiText("error.mcaddon.86", { p0: source }));
    put(`Quests_RP/textures/tzgq/${PANEL_TEXTURES[part]}.png`, bytes);
  }
  for (const name of ["detail_check_incomplete", "detail_check_ready", "start_badge_ready", "detail_divider", "detail_arrow_left", "detail_arrow_right", "vanilla_torch", "icon_lock", "secret_mark", "question_icon", "sidebar_current", "sidebar_group_open", "sidebar_group_closed", "sidebar_new"]) copyTexture(input, put, `${name}.png`);
  if (journal) for (const [code, bytes] of journalBars()) put(`Quests_RP/${JOURNAL_BAR}${code}.png`, bytes);
  if (related.length) {
    for (const state of ["locked", "active", "claimable", "complete"]) {
      put(`Quests_RP/${RELATED_ICON}${relatedCode(state)}.png`, input.template.get(`Quests_RP/textures/tzgq/${journal ? "journal/journal_state_" : "related_"}${state}.png`)!);
    }
    // Headings, and the moment a clicked row has no item.
    for (const none of ["n", ""]) put(`Quests_RP/${RELATED_ICON}${none}.png`, encodePNG(new Uint8Array(4), 1, 1));
  }
  if (!journal && input.config.campaigns.some(campaign => campaign.quests.length)) {
    for (const [code, source] of Object.entries(STATUS_BADGE_SOURCES)) {
      put(`Quests_RP/${STATUS_BADGE_PREFIX}${code}.png`, files.get(`Quests_RP/textures/tzgq/${source}.png`)!);
    }
    copyTexture(input, put, "status_badge_t.png");
    copyTexture(input, put, "status_badge_h.png");
    const transparentBadge = encodePNG(new Uint8Array(4), 1, 1);
    put(`Quests_RP/${STATUS_BADGE_PREFIX}n.png`, transparentBadge);
    // A texture binding can evaluate before visibility during a slot refresh.
    put(`Quests_RP/${STATUS_BADGE_PREFIX}.png`, transparentBadge);
  }
  // Rarity frames for the lottery panel, only when some random reward plays it.
  if (artConfig.campaigns.some(campaign => campaign.quests.some(quest => quest.rewards.some(lotteryAnimated)))) {
    for (let index = 0; index < LOTTERY_RARITIES.length; index++) copyTexture(input, put, `lot_frame_${index}.png`);
    for (const name of ["lot_fade_left", "lot_fade_right", "lot_solid"]) copyTexture(input, put, `${name}.png`);
  }
  const shade = new Uint8Array(3 * 3 * 4);
  for (let channel = 3; channel < shade.length; channel += 4) shade[channel] = 255;
  put("Quests_RP/textures/tzgq/chest_panel_shade.png", encodePNG(shade, 3, 3));
  putText(files, "Quests_RP/textures/tzgq/chest_panel_shade.json", `${JSON.stringify(LEGACY_CANVAS_SLICE)}\n`);
  for (const part of SHELL) copyTexture(input, put, `${PANEL_TEXTURES[part]}.json`);

  const item = input.config.bookItem;
  if (item && !forPreview) {
    applyBookRecipe(files, item);
    if (item.glint) {
      const path = "Quests_BP/items/quest_book.json";
      const definition = JSON.parse(decode(files.get(path)));
      definition["minecraft:item"].components["minecraft:glint"] = true;
      putText(files, path, JSON.stringify(definition, null, 2) + "\n");
    }
    await applyBookArt(files, input);
  }

  // The preview skips the structural self-check; every real export still runs it.
  const problems = forPreview ? [] : withUiLocale(input.siteLocale, () => [...selfCheck(files, required, externalTextures, input), ...checkSounds(files, input.config)]);
  if (problems.length) throw new Error(problems.join("\n"));
  return { files, built, chestUi, uiStats, iconStats, packDependencies, omittedQuestButtons, ignoredWarnings: gate.ignored, overLimit: gate.overLimit.length };
}

type ChestUi = ReturnType<typeof buildChestUi>;

function emptyUiStats() {
  return { controls: 0, total: 0, graph: 0, detail: 0, modal: 0, shared: 0, warning: false, averageDetail: 0, maxDetail: 0, components: {} as Record<string, number> };
}

function chestUiStats(chestUi: ChestUi, uiSource: string) {
  const groups = chestUi.tzgq_quest_book.controls[0].tzgq_data.controls;
  const bytes = (part: string) => new TextEncoder().encode(part).length;
  const total = bytes(uiSource);
  const sectionSize = (prefix: string) => groups.filter(group => Object.keys(group)[0].startsWith(prefix))
    .reduce((sum, group) => sum + bytes(JSON.stringify(group)), 0);
  const graph = sectionSize("tzgq_page_");
  const normalDetail = sectionSize("tzgq_detail_");
  const bountyDetail = sectionSize("tzgq_bounty_detail_");
  const detail = normalDetail + bountyDetail;
  const modal = sectionSize("tzgq_modal_");
  const detailSizes = groups.filter(group => /^tzgq_(?:bounty_)?detail_/.test(Object.keys(group)[0]))
    .map(group => bytes(JSON.stringify(group)));
  const components: Record<string, number> = {};
  for (const [key, value] of Object.entries(chestUi)) {
    const match = key.match(/^tzgq_tpl_(.+)_\d+$/);
    if (match) components[match[1]] = (components[match[1]] ?? 0) + bytes(JSON.stringify({ [key]: value }));
  }
  components.graph = graph;
  components.detailInstances = normalDetail;
  const bounty = sectionSize("tzgq_bounty_");
  if (bounty) components.bounty = bounty;
  components.modals = modal;
  components.shell = total - Object.values(components).reduce((sum, size) => sum + size, 0);
  const uiStats = {
    controls: countControls(chestUi), total, graph, detail, modal, shared: total - graph - detail, warning: total >= CHEST_UI_WARNING_BYTES,
    averageDetail: detailSizes.length ? Math.round(detail / detailSizes.length) : 0,
    maxDetail: Math.max(0, ...detailSizes), components,
  };
  return uiStats;
}

const emptyFrame = encodePNG(new Uint8Array(16 * 16 * 4), 16, 16);

function templateTexture(input: PackInput, name: string) {
  const bytes = input.template.get(`Quests_RP/textures/tzgq/${name}`);
  if (!bytes) throw new Error(uiText("error.mcaddon.86", { p0: name }));
  return bytes;
}
function copyTexture(input: PackInput, put: (path: string, bytes: Uint8Array) => void, name: string) {
  put(`Quests_RP/textures/tzgq/${name}`, templateTexture(input, name));
}

function replaced(path: string): boolean {
  return path.startsWith("Quests_RP/textures/tzgq/")
    || path === "Quests_BP/scripts/config/quests_config.js"
    || path === "Quests_BP/scripts/generated/build.js"
    || path === "Quests_BP/scripts/generated/layout.js"
    || path === "Quests_BP/scripts/generated/lottery.js"
    || path === "Quests_BP/manifest.json"
    || path === "Quests_RP/manifest.json"
    || path === "Quests_RP/ui/tzgq/layouts.json"
    || path === "Quests_RP/ui/server_form.json"
    || path === "Quests_RP/ui/_ui_defs.json"
    || (path.startsWith("Quests_RP/texts/") && path.endsWith(".lang"))
    || path === "Quests_RP/texts/languages.json"
    || path === "Quests_RP/textures/item_texture.json";
}

function putText(files: Map<string, Uint8Array>, path: string, text: string) {
  files.set(path, new TextEncoder().encode(text));
}

function decode(bytes: Uint8Array | undefined): string {
  return new TextDecoder().decode(bytes ?? new Uint8Array());
}

function versioned(identity: ExportIdentity, hasStructures: boolean, editing: boolean) {
  return {
    name: identity.name,
    description: "Configurable quest campaigns for Minecraft Bedrock",
    version: identity.version,
    min_engine_version: packVersions(hasStructures, editing).engine,
  };
}

function bpManifest(identity: ExportIdentity, external: PackReference[], hasStructures: boolean, editing: boolean) {
  return {
    format_version: 2,
    metadata: { product_type: "addon" },
    header: { ...versioned(identity, hasStructures, editing), uuid: identity.bpHeader },
    modules: [
      { type: "data", uuid: identity.bpData, version: identity.version },
      { type: "script", language: "javascript", entry: "scripts/main.js", uuid: identity.bpScript, version: identity.version },
    ],
    dependencies: [
      { uuid: identity.rpHeader, version: identity.version },
      { module_name: "@minecraft/server", version: packVersions(hasStructures, editing).server },
      // The administrator menu (docs/spec/admin-commands.md).
      { module_name: "@minecraft/server-ui", version: packVersions(hasStructures, editing).serverUi },
      ...external.flatMap(({ uuid, version }) => uuid && version && uuid !== identity.bpHeader && uuid !== identity.rpHeader
        ? [{ uuid, version }] : []),
    ],
  };
}

function rpManifest(identity: ExportIdentity, hasStructures: boolean, editing: boolean) {
  return {
    format_version: 2,
    metadata: { product_type: "addon" },
    capabilities: ["pbr"],
    header: { ...versioned(identity, hasStructures, editing), uuid: identity.rpHeader },
    modules: [{ type: "resources", uuid: identity.rpModule, version: identity.version }],
  };
}

function itemTexture() {
  return {
    resource_pack_name: "tzgq",
    texture_name: "atlas.items",
    texture_data: { tzgq_quest_book: { textures: "textures/items/book_written" } },
  };
}

/** Reissue an already checked pack without touching artwork, scripts or external dependencies. */
export async function withPackVersion(pack: PackResult, version: ExportIdentity["version"]): Promise<PackResult> {
  const files = new Map(pack.files);
  const bp = "Quests_BP/manifest.json";
  const rp = "Quests_RP/manifest.json";
  const resourceId = JSON.parse(decode(files.get(rp))).header.uuid;
  for (const path of [bp, rp]) {
    const manifest = JSON.parse(decode(files.get(path)));
    manifest.header.version = version;
    for (const module of manifest.modules) module.version = version;
    if (path === bp) {
      for (const dependency of manifest.dependencies) {
        if (dependency.uuid === resourceId) dependency.version = version;
      }
    }
    putText(files, path, JSON.stringify(manifest, null, 2) + "\n");
  }
  return { ...pack, files, bytes: await zipBytes(files) };
}

/** Adds one file to a finished pack. It is not part of the content that decides about a new version. */
export async function withPackFile<T extends Pick<PackResult, "files" | "bytes">>(pack: T, path: string, text: string): Promise<T> {
  const files = new Map(pack.files);
  putText(files, path, text);
  return { ...pack, files, bytes: await zipBytes(files) };
}

export async function zipBytes(files: Map<string, Uint8Array>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const path of [...files.keys()].sort()) {
    zip.file(path, files.get(path)!, { date: ZIP_EPOCH, compression: "DEFLATE", compressionOptions: { level: 9 } });
  }
  for (const entry of Object.values(zip.files)) entry.date = ZIP_EPOCH;
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 9 }, platform: "UNIX" });
}

/** See docs/spec/page-media-and-sounds.md for the 1 MiB interpolation. */
export function controlsWarning(n: number, site: PackInput["siteLocale"]) {
  return n > 2750 ? message(site, "ui.layers.controls", { n }) : "";
}

export function countControls(value: unknown): number {
  if (!value || typeof value !== "object") return 0;
  let count = 0;
  for (const [key, child] of Object.entries(value)) {
    if (key === "controls" && Array.isArray(child)) count += child.length;
    count += countControls(child);
  }
  return count;
}

/** Names that need more than one line in the journal's list, and the most lines any chapter or quest takes. */
function longNames(config: QuestConfig, table: Record<string, string>) {
  const wide: Record<string, number> = {}, widths: Record<string, number> = {};
  const limit: JournalLines = { chapter: 1, quest: 1 };
  const check = (kind: keyof JournalLines, key: string) => {
    if (table[key] === undefined) return;
    const width = widths[key] ?? JOURNAL_WRAP[kind];
    const lines = wide[key] ?? journalLines(table[key], width).split("\n").length;
    if (lines < 2) return;
    wide[key] = lines;
    widths[key] = width;
    limit[kind] = Math.min(3, Math.max(limit[kind], lines));
  };
  for (const campaign of config.campaigns) {
    for (const chapter of campaign.chapters) check("chapter", chapter.titleKey);
    for (const quest of campaign.quests) check("quest", quest.titleKey);
  }
  for (const board of config.bounties ?? []) for (const pool of board.pools) for (const offer of pool.bounties) check("quest", offer.titleKey);
  return { wide, widths, limit };
}

// Preflight counts definitions without loading textures or rasterizing edges.
// Each edge contributes one control regardless of its bounding rectangle.
async function estimateControls(config: QuestConfig, lang: LangPack, skin: SkinView["id"], target?: BookTarget) {
  const built = await buildLayouts(config, skin === "journal" ? lang : undefined, skin === "journal");
  const book = projectBook(config.campaigns, target, skin);
  let images = 0;
  for (const page of built.pages) {
    for (const edge of page.edges) edge.rect = { x: 0, y: 0, width: 1, height: 1 };
    const chapter = config.campaigns.find(c => c.id === page.campaignId)!.chapters.find(c => c.id === page.chapterId)!;
    if (skin !== "journal") images += effectiveLayers(config, chapter, chapter.pages.find(p => p.id === page.pageId)).filter(l => l.visible).length;
  }
  return images + countControls(buildChestUi(built.pages, new Set(), lang, book, built.modals, built.modalStart,
    undefined, undefined, skin, undefined, true, config.bounties, undefined, longNames(config, lang.zh_CN ?? lang.en_US ?? {}).limit));
}

// Projects and language maps are immutable snapshots. Only cache the latest view per snapshot.
const estimates = new WeakMap<QuestConfig, { lang: LangPack; key: string; count: Promise<number> }>();
export function estimateBookControls(config: QuestConfig, lang: LangPack, skin: SkinView["id"], target?: BookTarget) {
  const key = JSON.stringify([skin, target]);
  const cached = estimates.get(config);
  if (cached?.lang === lang && cached.key === key) return cached.count;
  const count = estimateControls(config, lang, skin, target);
  estimates.set(config, { key, lang, count });
  return count;
}

export function tameScript(source: string, tame: boolean, breed = false) {
  return source.replace(/^\/\/ @breed-begin\n([\s\S]*?)^\/\/ @breed-end\n/gm, breed ? "$1" : "")
    .replace(/^\/\/ @tame-begin\n([\s\S]*?)^\/\/ @tame-end\n/gm, tame ? "$1" : "")
    .replace(/\/\*@tame\*\/(.*?)\/\*@end\*\//g, tame ? "$1" : "");
}

// "Choose only one" quests: books without them keep their scripts byte-identical.
export function exclusiveScript(source: string, exclusive: boolean) {
  return source.replace(/^\/\/ @exclusive-begin\n([\s\S]*?)^\/\/ @exclusive-end\n/gm, exclusive ? "$1" : "")
    .replace(/\/\*@exclusive\*\/(.*?)\/\*@end\*\//g, exclusive ? "$1" : "")
    .replace(/^(.*) \/\/ @exclusive\n/gm, exclusive ? "$1\n" : "");
}

// Quests that can be changed in the game (docs/spec/ingame-editor.md).
export function editScript(source: string, editing: boolean) {
  return source.replace(/^\/\/ @edit-begin\n([\s\S]*?)^\/\/ @edit-end\n/gm, editing ? "$1" : "")
    .replace(/\/\*@edit\*\/(.*?)\/\*@end\*\//g, editing ? "$1" : "")
    .replace(/^(.*) \/\/ @edit\n/gm, editing ? "$1\n" : "");
}

// Quests shown on several pages. Books without them keep their scripts byte-identical.
export function linkScript(source: string, links: boolean) {
  return source.replace(/^\/\/ @links-begin\n([\s\S]*?)^\/\/ @links-end\n/gm, links ? "$1" : "")
    .replace(/\/\*@links\*\/(.*?)\/\*@end\*\//g, links ? "$1" : "");
}

// Quests that list related quests in their details (docs/spec/related-quests.md).
export function relatedScript(source: string, related: boolean) {
  return source.replace(/^\/\/ @related-begin\n([\s\S]*?)^\/\/ @related-end\n/gm, related ? "$1" : "");
}

// Quests with block pictures (docs/spec/quest-structures.md).
export function blockScript(source: string, pictures: boolean) {
  return source.replace(/^\/\/ @blocks-begin\n([\s\S]*?)^\/\/ @blocks-end\n/gm, pictures ? "$1" : "")
    .replace(/\/\*@blocks\*\/(.*?)\/\*@end\*\//g, pictures ? "$1" : "");
}

// Remove optional tool arguments and handlers completely for legacy exports.
export function toolScript(source: string, tools: boolean) {
  return source.replace(/^\/\/ @tools-begin\n([\s\S]*?)^\/\/ @tools-end\n/gm, tools ? "$1" : "")
    .replace(/\/\*@tools\*\/(.*?)\/\*@end\*\//g, tools ? "$1" : "");
}
