import { applyEdits, type GameEdit, type LinkQuests } from "./gameEdits";
import { remapGroups, revealIds, REVEAL_LIMIT, withGroups } from "../schema/reveal";
import { remapLinks } from "../schema/questLinks";
import Dexie from "dexie";
import { removePack } from "../editor/packReferences";
import { inspectSound } from "../audio/vorbis";
import { soundLimit, soundReferences, type SoundRef } from "../schema/sounds";
import { checkSoundBudget, currentSound } from "./soundFiles";
import { message, bindSiteLocale, defaultText } from "../i18n/messages";
import { baseLocales, initialSiteLocale, type SiteLocale } from "../i18n/registry";
import { moveOutline, type TreeItem, type TreePosition } from "./outline";
import { questIdLimit } from "../schema/propertyKeys";
import { STROKE, type EdgeWidth } from "../export/raster";
import { getReleaseArt, releaseIcon } from "../editor/releaseArt";
import { describeResource, entryTarget } from "../editor/resourceCatalog";
import { conditionIconItem, spawnEggTextures } from "../schema/conditionArt";
import { VANILLA_ICONS } from "../skin/vanilla-icons";
import { TOAST_MAX_VISIBLE_DEFAULT } from "../export/contract";
import { tidyToast, type QuestToast, type ToastColor, type ToastStyle } from "../skin/toast";
import { DEFAULT_BRIGHTNESS, type CanvasBlock } from "../skin/backdrop";
import { canvasClear, defaultClear } from "../skin/blueprint";
import { withColor, type EdgeColor, type TextColor } from "../skin/colors";
import type { AppearancePreset } from "./db";
import { questSlug, uniqueQuestSlug } from "../editor/questSlug";
import { deadlockPath } from "../schema/dependencies";
import { newExclusiveGroup, tidyExclusiveGroups } from "../schema/exclusive";
import { conditionTextKey, isConditionTextKey } from "../schema/conditionText";
import { mergePackResources, type PackCatalog, ITEM_CATALOG, MAIN_PACK_CATALOG, importedNames, readPackImport, readStoredCatalog, readStoredItemNames, type ImportedResources, type ItemNames } from "../editor/mainPack";
import { DESKTOP_TARGET, FULL_TARGET, defaultPageSize, canvasViewport, projectBook, pageInset, visibleCanvasGuide, type BookTarget } from "../editor/canvasFit";
import { firstSafeCenter, inPageSafeArea } from "../editor/safeArea";
import { create } from "zustand";
import { edgePolyline, nearestSegment } from "../editor/edgeGeometry";
import { NODE_HALF, NODE_SIZE, boxesOverlap, frameSize, pageContentBounds, type Point } from "../editor/geometry";
import { MAX_ROW_STEP, NODE_STEP, arrangePoints, canPlace, chainPoints, pastePoints } from "../editor/editGeometry";
import { JOURNAL_COLUMN_STEP, JOURNAL_NODE_MIN_Y, JOURNAL_ROW_STEP, clampJournalPage } from "../editor/journalLines";
import type { PreviewMode } from "../editor/preview";
import { newPageTitleKey, projectKeys } from "../schema/projectText";
import { loadNameShards, pickerName } from "../editor/resourceNames";
import { cloneLang, type LangPack } from "../schema/lang";
import { EDITOR_SCHEMA_VERSION } from "../schema/limits";
import { canRecord, readHistory } from "./repairProject";
import { newGuide } from "../guide/edit";
import { guideSchema, type Guide } from "../guide/schema";
import { legacyLayers, loadOrKeep } from "../schema/migrate";
import { samePageDepEdges, pageEdges } from "../schema/edges";
import { isAt, linkAt, nodeAt, pageNodes, placeNode, pruneLinks, withLinks, type PageNode } from "../schema/links";
import { loadSampleConfig, sampleLang } from "../schema/sample";
import { usesStructures, isConfigId, isResourceId, type Chapter, type Edge, type Quest, type QuestConfig, type Recipe, type RecipeCell, type Station } from "../schema/quest";
import { mergeUi } from "../editor/stationSource";
import type { QuestStructure } from "../schema/structureShape";
import { mapRecipes, moveCells, type SlotMoves } from "../schema/station";
import { db, type ProjectRow, type QuestNaming, type SessionRow } from "./db";
import { backgroundFileError, backgroundTotalBytes, backgroundTotalError, usedBackgroundIds } from "../export/background";
import { pngSize } from "../editor/nineSlice";
import { decodeBackup, encodeBackup } from "./backup";
import { usedCatalog } from "./packBackup";
import { isPng, isUploadIconId, resolveIconBlobs, type SkinOverrides } from "../skin/uploads";
import type { SkinId } from "../skin/frames";
import { shouldShowImportGuide } from "./guide";
import {
  duplicateProject,
  lockAfterExport,
  trySetProgressMode,
  unlockProject,
  type ExportIdentity,
  type ProgressMode,
} from "./progressMode";

type HistoryEntry = SessionRow["history"][number];
export type Selection = { kind: "quest"; id: string } | { kind: "edge"; index: number } | { kind: "quests"; ids: string[] } | { kind: "campaign" | "chapter" | "page" } | null;
type Clipboard = { nodes: Quest[]; edges: Edge[]; lang: LangPack; source: { projectId: string | null; campaignId: string } };

export type DragPreview = { pointer: Point } & (
  { kind: "nodes"; positions: Record<string, Point>; delta: Point } |
  { kind: "waypoint"; edge: number; index: number; point: Point }
);

type EditorState = {
  ready: boolean;
  hadStoredProjects: boolean;
  guide: boolean;
  corrupt: string | null;
  corruptReason?: string;
  projects: { id: string; name: string; updatedAt: number }[];
  projectId: string | null;
  name: string;
  config: QuestConfig;
  lang: LangPack;
  skinId: SkinId;
  skinOverrides: SkinOverrides;
  uploadedIconIds: ReadonlySet<string>;
  identity: ExportIdentity | null;
  progressModeLocked: boolean;
  lockedModes: Record<string, ProgressMode>;
  dismissedGuide: boolean;
  campaignId: string;
  chapterId: string;
  pageId: string;
  selection: Selection;
  placementMessage: string;
  notifyPlacement: () => void;
  notifyTooWide: (width: number) => void;
  locale: SiteLocale;
  automaticQuestIds: string[];
  frozenQuestIds: string[];
  grantStarterBook: boolean;
  animateIconSequences: boolean;
  edgeWidth: EdgeWidth;
  bookTarget: BookTarget;
  setBookTarget: (target: BookTarget) => void;
  setEdgeWidth: (width: EdgeWidth) => void;
  appearancePresets: AppearancePreset[];
  entityVisibility: Record<string, boolean>;
  setEntityVisibility: (id: string, visible?: boolean) => void;
  setAppearancePresets: (presets: AppearancePreset[]) => void;
  setClaimExclusion: (enabled: boolean) => void;
  /** Turns the related section of the selected quests on or off. */
  setRelated: (enabled: boolean) => void;
  /** Saves a description with a new quest link and opens the section that lists it, as one step to undo. */
  addQuestLink: (id: string, description: string) => void;
  /** Without a size, only the shape changes. */
  applyAppearancePreset: (preset: Pick<AppearancePreset, "shape"> & Partial<AppearancePreset>) => void;
  setBookItem: (value: QuestConfig["bookItem"]) => void;
  setGrantStarterBook: (value: boolean) => void;
  setAnimateIconSequences: (value: boolean) => void;
  questNaming: Record<string, QuestNaming>;
  setQuestTitle: (questId: string, locale: SiteLocale, title: string, automatic?: boolean) => Promise<void>;
  saveStates: Record<string, "saving" | "saved" | "failed">;
  clipboard: Clipboard | null;
  siteLocale: SiteLocale;
  setSiteLocale: (locale: SiteLocale) => void;
  setLocale: (locale: SiteLocale) => void;
  tightenPage: () => void;
  resizePage: (width: number, height: number, shift?: Point) => void;
  setPageTitle: (campaignId: string, chapterId: string, pageId: string, value: string) => void;
  setPinActionBar: (enabled: boolean) => void;
  setJournalFlowchart: (enabled: boolean) => void;
  setCanvasTransparency: (percent: number) => void;
  /** Without a value the skin's own colour is back. `follows` replaces the last step to undo. */
  setBookColor: (kind: "edges" | "text", name: EdgeColor | TextColor, value: string | undefined, follows?: boolean) => void;
  resetBookColors: () => void;
  /** The time of day behind a transparent canvas in the preview. */
  /** Changes the completion toasts of the whole book. */
  setToast: (patch: { style?: ToastStyle; maxVisible?: number }) => void;
  setToastColor: (name: ToastColor, value: string | undefined, follows?: boolean) => void;
  /** Writes one line of a quest's toast in the current language. A line without any text goes back to the default. */
  setToastText: (id: string, field: keyof QuestToast, value: string, of?: ToastOwner) => void;
  /** Leaves out the brightness when it is the default. */
  setCanvasBlock: (block: CanvasBlock | undefined) => void;
  /** While the brightness slider moves; not saved. */
  previewBrightness?: number;
  setPreviewBrightness: (percent: number | undefined) => void;
  previewNight: boolean;
  setPreviewNight: (night: boolean) => void;
  setCheckedLocale: (locale: SiteLocale, checked: boolean) => void;
  setPageSkipWhenEmpty: (enabled: boolean) => void;
  setPageVisibilityMode: (mode: "all" | "lookahead") => void;
  shortenQuestId: (id: string) => Promise<void>;
  generateChain: (count: number, axis?: "x" | "y", after?: string, at?: { x: number; y: number }, step?: number) => boolean;
  copyNodes: () => void;
  pasteNodes: (withDependencies?: boolean) => boolean;
  /** Copied quests that this page can link to: still in the series, and not shown here yet. */
  linkable: () => Quest[];
  pasteLinks: () => boolean;
  /** Shows quests on another page as well (docs/spec/linked-quests.md) and goes there. */
  addLinks: (quests: Pick<Quest, "id" | "x" | "y" | "shape" | "frameSize">[], target?: { chapterId: string; pageId: string }, at?: Point) => boolean;
  updateLink: (id: string, patch: { hideUntilOriginal?: true }) => void;
  arrangeNodes: (axis: "x" | "y", distribute: boolean) => boolean;
  dropTree: (source: TreeItem, target: TreeItem, position: TreePosition) => boolean;
  reorder: (kind: "campaign" | "chapter" | "page", from: string, to: string, position?: "before" | "after") => void;
  zoom: number;
  pan: { x: number; y: number };
  preview: PreviewMode;
  display: "graph" | "list" | "package";
  history: HistoryEntry[];
  historyIndex: number;
  publicAssets: boolean;
  blobCount: number;
  iconUrls: Record<string, string>;
  soundFiles: Record<string, Uint8Array>;
  importSound: (file: File) => Promise<string>;
  removeSound: (id: string) => void;
  setSound: (event: keyof NonNullable<QuestConfig["sounds"]>, value: SoundRef) => void;
  backgroundFiles: Record<string, Uint8Array>;
  backgroundUrls: Record<string, string>;
  backgroundSizes: Record<string, readonly [number, number]>;
  backgroundUnlocked: boolean;
  itemNames: ItemNames;
  importedResources: ImportedResources;
  setAddonDependencyMode: (mode: NonNullable<QuestConfig["addonDependencyMode"]>) => void;
  setMissingChapterPolicy: (policy: NonNullable<QuestConfig["missingChapterPolicy"]>) => void;
  packCatalog: PackCatalog;
  removeImportedPack: (id: string) => void;
  packFiles: string[];
  importMainPack: (files: File[], append?: boolean) => Promise<number>;
  boot: () => Promise<void>;
  dismissGuide: () => void;
  selectProject: (id: string) => Promise<void>;
  createProject: (name?: string, template?: "blank" | "sample" | "guide" | "guideSample", sourceLocale?: SiteLocale) => Promise<void>;
  duplicate: (id?: string) => Promise<void>;
  removeProject: (id?: string) => Promise<void>;
  undo: () => void;
  redo: () => void;
  setPreview: (preview: PreviewMode) => void;
  setDisplay: (display: "graph" | "list" | "package") => void;
  setZoom: (zoom: number, pan: { x: number; y: number }) => void;
  resetView: () => void;
  select: (selection: Selection) => void;
  openPage: (campaignId: string, chapterId: string, pageId: string) => void;
  dragPreview: DragPreview | null;
  setDragPreview: (preview: DragPreview | null) => void;
  finishDrag: () => Point | undefined;
  moveQuest: (id: string, x: number, y: number) => boolean;
  nudge: (dx: number, dy: number) => void;
  /** Adds a quest to the first free spot of a journal page, which grows downwards when it is full. */
  addQuestToPage: () => string | undefined;
  addQuest: (x: number, y: number, condition?: Quest["conditions"][number]) => string | undefined;
  clearWaypoints: (index: number) => void;
  deleteTreeEntry: (kind: "chapter" | "page") => void;
  /** Two successors of which the player can finish only one. */
  addFork: (after: string, columnStep: number, rowStep: number) => boolean;
  /** Puts quests in a "choose only one" group: a new one by default, or none with null. */
  setExclusive: (ids: string[], group?: string | null) => void;
  setDepRow: (fromId: string, toId: string, unlock: boolean, display: boolean) => void;
  addDep: (fromId: string, toId: string) => void;
  removeDep: (fromId: string, toId: string) => void;
  toggleEdge: (index: number, flag: "hidden" | "decorative") => void;
  setEdgeRoute: (index: number, route: NonNullable<Edge["route"]>) => void;
  insertWaypoint: (edgeIndex: number, point: Point) => void;
  removeWaypoint: (edgeIndex: number, waypointIndex: number) => void;
  setWaypoint: (edgeIndex: number, waypointIndex: number, x: number, y: number) => void;
  resizeSelectedNodes: (steps: number, now?: number) => boolean;
  updateQuest: (id: string, patch: Partial<Quest>, initialResource?: boolean) => Promise<void>;
  /** Saves a quest's recipes together with their display names. */
  setRecipes: (id: string, recipes: Recipe[], strings: LangPack) => void;
  /** The same for its block pictures. */
  setStructures: (id: string, structures: QuestStructure[], strings: LangPack) => void;
  /** Adds or changes one of the project's own stations. Items follow the slots they are in. */
  saveStation: (station: Station, moves: SlotMoves, strings: LangPack) => void;
  deleteStation: (id: string) => void;
  setBounties: (boards: NonNullable<QuestConfig["bounties"]>, strings?: LangPack) => void;
  deleteSelection: () => void;
  applyTranslations: (expected: Pick<EditorState, "projectId" | "config" | "lang">, lang: LangPack) => Promise<void>;
  setLang: (locale: SiteLocale, key: string, value: string | undefined, draft?: HistoryEntry) => void;
  setConditionText: (questId: string, conditionId: string, value: string) => void;
  setSkin: (skinId: SkinId) => void;
  setName: (name: string, id?: string) => Promise<void>;
  updateChapter: (id: string, patch: Partial<Pick<Chapter, "color" | "requires" | "hiddenUntilUnlocked" | "completionToast" | "completionSound" | "background" | "lockedProgress">>) => void;
  setCampaignLockedProgress: (value: Chapter["lockedProgress"]) => void;
  setBookBackground: (background: QuestConfig["background"]) => void;
  activeLayer?: string;
  layerScope?: "book" | "chapter" | "page";
  setLayers: (layers: QuestConfig["backgroundLayers"], scope?: "book" | "chapter" | "page") => void;
  setPageBackground: (background: Chapter["pages"][number]["background"]) => void;
  setBackgroundUnlocked: (unlocked: boolean) => void;
  saveBackground: (assetId: string, bytes: Uint8Array, prospective?: QuestConfig) => Promise<string | null>;
  setChapterIcon: (chapterId: string, icon: string) => void;
  setProgress: (mode: ProgressMode) => string | null;
  unlockModes: () => void;
  addChapter: (branch?: "main" | "side") => void;
  setChapterBranch: (chapterId: string, branch: "main" | "side") => void;
  /** Sidebar groups of the current campaign (docs/spec/chapter-sidebar.md). Returns the new group id. */
  addChapterGroup: (title: string, chapterId?: string) => string | undefined;
  setChapterGroup: (chapterId: string, group: string | undefined) => void;
  updateChapterGroup: (groupId: string, patch: { collapsed?: boolean }) => void;
  moveChapterGroup: (groupId: string, direction: -1 | 1) => void;
  deleteChapterGroup: (groupId: string) => void;
  addPage: () => void;
  moveChapter: (id: string, direction: -1 | 1) => void;
  rename: (kind: "chapter" | "page" | "quest" | "condition", id: string, next: string, questId?: string, automatic?: boolean) => void;
  noteIdentity: (identity: ExportIdentity) => void;
  noteExported: () => void;
  importBlobs: (files: { logicalId: string; blob: Blob }[]) => Promise<void>;
  backupProject: (catalogOrId?: PackCatalog | string) => Promise<string>;
  /** `fresh`: a pack of its own, with new UUIDs, instead of the next version of the old one. */
  restoreProject: (text: string, fresh?: boolean) => Promise<void>;
  setEmbedBackup: (enabled: boolean) => void;
  /** One step of undo for the guide and its texts. Texts that nothing uses any more go away. */
  editGuide: (guide: Guide, lang?: LangPack) => void;
  setIngameEditing: (enabled: boolean) => void;
  /** The backup that goes into an exported add-on (docs/spec/pack-backup.md §2). */
  /** Quests changed in the game, as one step (docs/spec/ingame-editor.md). */
  mergeGameEdits: (edits: readonly GameEdit[]) => void;
  packBackup: (identity: ExportIdentity | null, pictures: boolean) => Promise<string>;
  readUploads: () => Promise<Map<string, Uint8Array>>;
  downloadCorrupt: () => void;
};

const packChanges = new WeakMap<HistoryEntry, { before: PackCatalog; after: PackCatalog }>();

/** Loaded only by those who want it. */
async function guideSample(): Promise<{ guide: Guide; lang: LangPack }> {
  const { guide, lang } = (await import("../guide/sample.json")).default;
  return { guide: guideSchema.parse(guide), lang };
}

// A channel never receives its own messages. Notify other open export dialogs only after commit.
export const projectUpdates = typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
  ? new BroadcastChannel("btb.project.saved") : undefined;
const projectRevisions = new Map<string, number>();
// A legacy row stays untouched while browsing, changing locale or exporting
// a backup. Its first content save upgrades both stores together.
const pendingMigration = new Set<string>();
// Keep only the last committed identity, without retaining large inactive libraries.
const savedCatalogs = new Map<string, WeakRef<PackCatalog>>();
const projectTimers = new Map<string, ReturnType<typeof setTimeout>>();
const resetCamera = { zoom: 1, pan: { x: 0, y: 0 } };
let booting: Promise<void> | null = null;

function snapshot(config: QuestConfig, lang: LangPack): string {
  return JSON.stringify({ config, lang });
}

function pushHistory(history: HistoryEntry[], index: number, config: QuestConfig, lang: LangPack, rename?: HistoryEntry["questRename"], transfer?: HistoryEntry["transfer"]) {
  if (history[index] && snapshot(history[index].config, history[index].lang) === snapshot(config, lang)) {
    return { history, historyIndex: index };
  }
  const next = history.slice(0, index + 1);
  next.push({ config, lang, ...(transfer ? { transfer } : {}), ...(rename ? { questRename: rename } : {}) });
  while (next.length > 50) next.shift();
  return { history: next, historyIndex: next.length - 1 };
}

function firstLocation(config: QuestConfig) {
  const campaign = config.campaigns[0];
  // A guide has no quests to look at.
  if (!campaign) return { campaignId: "", chapterId: "", pageId: "" };
  const chapter = [...campaign.chapters].sort((a, b) => a.order - b.order)[0];
  return { campaignId: campaign.id, chapterId: chapter.id, pageId: chapter.pages[0].id };
}

function treeState(state: EditorState, config: QuestConfig, transfer?: HistoryEntry["transfer"], undo = false): Partial<EditorState> {
  const extra: Partial<EditorState> = {};
  if (!currentPage(config, state.campaignId, state.chapterId, state.pageId)) {
    const chapter = currentChapter(config, state.campaignId, state.chapterId);
    Object.assign(extra, chapter ? { pageId: chapter.pages[0].id } : firstLocation(config), resetCamera, { selection: null });
  }
  if (transfer) {
    const from = undo ? transfer.to : transfer.from;
    const to = undo ? transfer.from : transfer.to;
    const keys = new Map(transfer.ids.map(id => [from + "/" + id, to + "/" + id]));
    const naming = { ...state.questNaming };
    for (const [old, next] of keys) if (naming[old]) {
      naming[next] = naming[old];
      delete naming[old];
    }
    extra.questNaming = naming;
    extra.automaticQuestIds = state.automaticQuestIds.map(key => keys.get(key) ?? key);
  }
  return extra;
}

export const NODE_RESIZE_GAP_MS = 400;

export const useEditor = create<EditorState>((set, get) => {
  const siteLocale = initialSiteLocale();
  let resizeGesture: { time: number; key: string; history: HistoryEntry[] } | undefined;
  const applyPackCatalog = (packCatalog: PackCatalog) => {
    const state = get();
    const importedResources = mergePackResources(packCatalog.packs);
    const itemNames = { ...state.itemNames };
    const iconUrls = { ...state.iconUrls };
    for (const key of Object.keys(state.importedResources)) {
      delete itemNames[key];
      if (!state.uploadedIconIds.has(key)) { URL.revokeObjectURL(iconUrls[key]); delete iconUrls[key]; }
    }
    for (const [key, resource] of Object.entries(importedResources)) if (resource.icon && !state.uploadedIconIds.has(key)) iconUrls[key] = resource.icon.url;
    set({ packCatalog, importedResources, itemNames: { ...itemNames, ...importedNames(importedResources) }, iconUrls,
      packFiles: [...packCatalog.packs.map(pack => pack.name), ...packCatalog.legacyAddons] });
    if (state.projectId) void readIconUrls(state.projectId, state.skinOverrides, importedResources).then(next => {
      if (get().projectId !== state.projectId || get().packCatalog !== packCatalog) replaceIconUrls(next.iconUrls, {});
      else set({ iconUrls: replaceIconUrls(get().iconUrls, next.iconUrls), uploadedIconIds: next.uploadedIconIds });
    });
  };
  const changePackCatalog = (after: PackCatalog) => {
    const state = get();
    if (after === state.packCatalog) return;
    if (!canRecord(state.config)) return;
    const entry = { config: state.config, lang: state.lang };
    packChanges.set(entry, { before: state.packCatalog, after });
    const history = [...state.history.slice(0, state.historyIndex + 1), entry].slice(-50);
    applyPackCatalog(after);
    set({ history, historyIndex: history.length - 1 });
    void persistSession(get());
    scheduleProject();
  };
  const commit = (config: QuestConfig, lang: LangPack, extra: Partial<EditorState> = {}, rename?: HistoryEntry["questRename"], replaceLast = false, transfer?: HistoryEntry["transfer"]) => {
    const previous = get();
    config = tidyExclusiveGroups(config);
    if (!canRecord(config)) return;
    const history = replaceLast
      ? { history: [...previous.history.slice(0, previous.historyIndex), { config, lang }], historyIndex: previous.historyIndex }
      : pushHistory(previous.history, previous.historyIndex, config, lang, rename, transfer);
    if (history.history === previous.history) {
      if (Object.keys(extra).length) {
        set(extra);
        void persistSession(get());
      }
      return;
    }
    const firstStructure = config !== previous.config && usesStructures(config) && !usesStructures(previous.config);
    set({ config, lang, ...history, placementMessage: firstStructure ? message(previous.siteLocale, "ui.structure.engine") : "", ...extra });
    void persistSession(get());
    scheduleProject();
  };

  /** New quests at the given points: one after another, or all following the same parent. */
  const addNodes = (state: EditorState, points: Point[], parent: string | undefined, chained: boolean, exclusiveGroup?: string) => {
    const used = reservedQuestIds(state);
    const lang = cloneLang(state.lang);
    let previous = parent;
    const edges: Edge[] = [];
    const nodes = points.map(({ x, y }) => {
      const id = newQuestId(state, used);
      used.add(id);
      const titleKey = `tzgq.campaign.${state.campaignId}.${id}`;
      const descriptionKey = `${titleKey}_desc`;
      for (const locale of defaultLocales(state.siteLocale)) {
        const bucket = lang[locale] ??= {};
        bucket[titleKey] = defaultText("quest", locale, { n: id.split("_").at(-1) });
        bucket[descriptionKey] = defaultText("description", locale);
      }
      const node: Quest = {
        id, chapterId: state.chapterId, pageId: state.pageId, x, y, titleKey, descriptionKey,
        icon: "book", shape: "circle", deps: previous ? [previous] : [], depMode: "all",
        conditions: [{ id: "confirm", type: "checkmark" }], rewards: [],
        ...(exclusiveGroup ? { exclusiveGroup } : {}),
      };
      if (previous) edges.push({ from: previous, to: id });
      if (chained) previous = id;
      return node;
    });
    commit(appendNodes(state, nodes, edges), lang, { selection: { kind: "quest", id: nodes[nodes.length - 1].id },
      automaticQuestIds: followNewQuests(state, nodes.map(node => node.id)),
      questNaming: { ...state.questNaming, ...Object.fromEntries(nodes.map(node => [`${state.campaignId}/${node.id}`, {}])) } });
  };

  return {
    ready: false,
    hadStoredProjects: false,
    automaticQuestIds: [],
    questNaming: {},
    frozenQuestIds: [],
    grantStarterBook: true,
    animateIconSequences: true,
    edgeWidth: 6,
    bookTarget: DESKTOP_TARGET,
    setBookTarget(bookTarget) { set({ bookTarget }); scheduleProject(); },
    setEdgeWidth(edgeWidth) { set({ edgeWidth }); scheduleProject(); },
    entityVisibility: {},
    setEntityVisibility(id, visible) {
      if (!isResourceId(id) && !(id.startsWith("item:") && isResourceId(id.slice(5)))) return;
      const next = { ...get().entityVisibility };
      if (visible === undefined) delete next[id];
      else next[id] = visible;
      set({ entityVisibility: next });
      scheduleProject();
    },
    appearancePresets: [],
    setAppearancePresets(appearancePresets) {
      set({ appearancePresets });
      scheduleProject();
    },
    setRelated(enabled) {
      const state = get();
      const ids = new Set(selectedIds(state.selection));
      if (!ids.size) return;
      commit(mapQuests(state.config, state.campaignId, quest => {
        if (!ids.has(quest.id) || enabled === !!quest.related) return quest;
        const { related: _related, ...rest } = quest;
        return enabled ? { ...rest, related: { deps: true } } : rest;
      }), state.lang);
    },
    addQuestLink(id, description) {
      const state = get();
      const quest = currentQuests(state.config, state.campaignId).find(entry => entry.id === id);
      if (!quest) return;
      const config = quest.related ? state.config
        : mapQuests(state.config, state.campaignId, entry => entry.id === id ? { ...entry, related: { deps: true } } : entry);
      state.setLang(state.locale, quest.descriptionKey, description, { config, lang: state.lang });
    },
    setClaimExclusion(enabled) {
      const state = get();
      const ids = new Set(selectedIds(state.selection));
      if (!ids.size) return;
      commit(mapQuests(state.config, state.campaignId, quest =>
        ids.has(quest.id) ? { ...quest, excludeFromClaimAll: enabled ? true : undefined } : quest), state.lang);
    },
    applyAppearancePreset({ shape, frameSize }) {
      const state = get();
      const ids = selectedIds(state.selection);
      if (!ids.length) return;
      commit(placeNodes(state.config, state, node => ids.includes(node.id) ? { shape, ...(frameSize === undefined ? {} : { frameSize }) } : undefined), state.lang);
    },
    guide: false,
    corrupt: null,
    projects: [],
    projectId: null,
    name: defaultText("expedition", siteLocale),
    config: loadSampleConfig(),
    lang: sampleLang,
    skinId: "adrift",
    skinOverrides: {},
    uploadedIconIds: new Set(),
    identity: null,
    progressModeLocked: false,
    lockedModes: {},
    dismissedGuide: false,
    ...firstLocation(loadSampleConfig()),
    selection: null,
    placementMessage: "",
    notifyPlacement() { set({ placementMessage: message(get().siteLocale, "ui.notEnoughSpaceHereMoveTheNodesOr") }); },
    notifyTooWide(width) { set({ placementMessage: message(get().siteLocale, "ui.nodeWidth", { width }) }); },
    locale: siteLocale,
    saveStates: {},
    siteLocale,
    setSiteLocale(locale) {
      set({ siteLocale: locale });
      try { localStorage.setItem("tzgq.siteLocale", locale); } catch { /* Session only. */ }
      void persistSession(get());
    },
    clipboard: null,
    setLocale(locale) { set({ locale }); void persistSession(get()); },
    tightenPage() {
      const state = get();
      const bounds = pageContentBounds(pageQuests(state), currentEdges(state), state.edgeWidth);
      if (bounds) state.resizePage(Math.max(1, Math.ceil(bounds.right + 8)), Math.max(1, Math.ceil(bounds.bottom + 8)));
    },
    previewNight: false,
    setPreviewNight(previewNight) { set({ previewNight }); },
    setToast(patch) {
      const { config: { toast: old, ...next }, lang } = get();
      const toast = tidyToast({ ...old, ...patch }, TOAST_MAX_VISIBLE_DEFAULT);
      if (toast?.style === old?.style && toast?.maxVisible === old?.maxVisible) return;
      commit(toast ? { ...next, toast } : next, lang);
    },
    setToastColor(name, value, follows = false) {
      const { config: { toast: old, ...next }, lang } = get();
      const toast = tidyToast({ ...old, colors: { ...old?.colors, [name]: value } }, TOAST_MAX_VISIBLE_DEFAULT);
      if (toast?.colors?.[name] === old?.colors?.[name]) return;
      commit(toast ? { ...next, toast } : next, lang, {}, undefined, follows);
    },
    setToastText(id, field, value, of = "quest") {
      const { config, campaignId, locale, lang: old } = get();
      const quest = of === "quest" && currentQuests(config, campaignId).find(entry => entry.id === id);
      const bounty = of !== "quest" && config.bounties?.flatMap(board => board.pools.flatMap(pool => pool.bounties)).find(entry => entry.id === id);
      const owner = quest || bounty;
      if (!owner) return;
      const current = bounty && of === "failToast" ? bounty.failToast : owner.toast;
      const key = current?.[field] ?? (bounty ? `tzgq.bounty.${id}.${of === "toast" ? "toast" : "fail_toast"}_${field === "headingKey" ? "heading" : "name"}`
        : `tzgq.campaign.${campaignId}.${id}${toastSuffix[field]}`);
      const text = value.trim();
      if ((old[locale]?.[key] ?? "") === text) return;
      const lang = cloneLang(old);
      if (text) (lang[locale] ??= {})[key] = text;
      else delete lang[locale]?.[key];
      const used = Object.values(lang).some(strings => strings?.[key]?.trim());
      if (!used) for (const strings of Object.values(lang)) delete strings?.[key];
      const { headingKey, nameKey }: QuestToast = { ...current, [field]: used ? key : undefined };
      const next: QuestToast | undefined = headingKey || nameKey ? { ...(headingKey ? { headingKey } : {}), ...(nameKey ? { nameKey } : {}) } : undefined;
      const change = <T extends object>(entry: T, name: ToastOwner): T => {
        const copy = { ...entry } as Record<string, unknown>;
        if (next) copy[name] = next;
        else delete copy[name];
        return copy as T;
      };
      commit(quest ? mapCampaign(config, campaignId, campaign => ({ ...campaign, quests: campaign.quests.map(entry => entry.id === id ? change(entry, "toast") : entry) }))
        : { ...config, bounties: config.bounties!.map(board => ({ ...board, pools: board.pools.map(pool => ({ ...pool,
          bounties: pool.bounties.map(entry => entry.id === id ? change(entry, of) : entry) })) })) }, lang);
    },
    setPreviewBrightness(previewBrightness) { if (get().previewBrightness !== previewBrightness) set({ previewBrightness }); },
    setCanvasBlock(block) {
      const { config: { canvasBlock: old, ...next }, lang } = get();
      const { texture, brightness = DEFAULT_BRIGHTNESS } = block ?? {};
      if (texture === old?.texture && (!texture || brightness === (old?.brightness ?? DEFAULT_BRIGHTNESS))) return;
      commit(texture ? { ...next, canvasBlock: { texture, ...(brightness === DEFAULT_BRIGHTNESS ? {} : { brightness }) } } : next, lang);
    },
    setCanvasTransparency(percent) {
      const { config, lang, skinId } = get();
      if (canvasClear(config, skinId) === percent) return;
      const next = { ...config };
      if (percent !== defaultClear(config, skinId)) next.canvasTransparency = percent;
      else delete next.canvasTransparency;
      commit(next, lang);
    },
    setBookColor(kind, name, value, follows = false) {
      const { config, lang } = get();
      if (config.colors?.[kind]?.[name as never] === value) return;
      const { colors: old, ...next } = config;
      const colors = withColor(old, kind, name, value);
      commit(colors ? { ...next, colors } : next, lang, {}, undefined, follows);
    },
    resetBookColors() {
      const { config: { colors, ...next }, lang } = get();
      if (colors) commit(next, lang);
    },
    setJournalFlowchart(enabled) {
      const { config, lang } = get();
      const next = { ...config };
      if (enabled) delete next.journalFlowchart;
      else next.journalFlowchart = false;
      commit(next, lang);
    },
    setCheckedLocale(locale, checked) {
      const { config, lang } = get();
      const rest = (config.checkedLocales ?? []).filter(id => id !== locale);
      const next = { ...config, checkedLocales: checked ? [...rest, locale] : rest };
      if (!next.checkedLocales.length) delete (next as Partial<typeof next>).checkedLocales;
      commit(next, lang);
    },
    setPinActionBar(enabled) {
      const { config, lang } = get();
      const next = { ...config };
      if (enabled) delete next.pinActionBar;
      else next.pinActionBar = false;
      commit(next, lang);
    },
    setPageTitle(campaignId, chapterId, pageId, value) {
      const state = get();
      const page = currentPage(state.config, campaignId, chapterId, pageId);
      if (!page || (!page.titleKey && !value.trim())) return;
      const titleKey = page.titleKey ?? newPageTitleKey(state.config, campaignId, chapterId, pageId);
      const config = page.titleKey ? state.config : mapPages(state.config, campaignId, chapterId, entry =>
        entry.id === pageId ? { ...entry, titleKey } : entry);
      state.setLang(state.locale, titleKey, value.trim() || undefined, { config, lang: state.lang });
    },
    setPageSkipWhenEmpty(enabled) {
      const state = get();
      commit(mapPages(state.config, state.campaignId, state.chapterId, page => {
        if (page.id !== state.pageId) return page;
        const copy = { ...page };
        if (enabled) copy.skipWhenEmpty = true;
        else delete copy.skipWhenEmpty;
        return copy;
      }), state.lang);
    },
    setPageVisibilityMode(mode) {
      const state = get();
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      const next = mode === "lookahead" ? "lookahead" : undefined;
      if (!page || page.visibilityMode === next) return;
      commit(mapPages(state.config, state.campaignId, state.chapterId, entry => {
        if (entry.id !== state.pageId) return entry;
        const copy = { ...entry };
        if (next) copy.visibilityMode = next;
        else delete copy.visibilityMode;
        return copy;
      }), state.lang);
    },
    resizePage(width, height, shift = { x: 0, y: 0 }) {
      if (get().skinId === "journal") ({ width, height } = clampJournalPage(width, height));
      if (![width, height].every(value => Number.isSafeInteger(value) && value > 0) ||
          width > 4096 || (get().skinId !== "journal" && height > 4096) ||
          ![shift.x, shift.y].every(Number.isSafeInteger)) return;
      const state = get();
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      if (!page || page.width === width && page.height === height && !shift.x && !shift.y) return;
      commit(resizePageConfig(state, width, height, shift), state.lang);
    },
    generateChain(count, axis = "x", after, at, step = NODE_STEP) {
      if (!Number.isInteger(step) || step < (get().skinId === "journal" ? 16 : NODE_SIZE) || step > MAX_ROW_STEP) return false;
      const state = get();
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      const occupied = pageQuests(state);
      const parent = occupied.find((quest) => quest.id === after);
      if (!page || (after && !parent) || !Number.isSafeInteger(count) || count < 1 || count > 100) return false;
      const points = chainPoints(parent ?? at ?? firstSafeCenter, count, axis, !!parent, step)
        .map(point => state.skinId === "journal" ? { ...point, y: Math.max(22, point.y) } : point);
      if (canPlace(points, occupied, page)) {
        addNodes(state, points, parent?.id, true);
        return true;
      }
      // Pages of a full-screen book start small, so they grow with the row, up to the width a computer shows.
      if (state.bookTarget.kind !== "full" || state.skinId === "journal") return false;
      const size = {
        width: Math.max(page.width, Math.min(visibleCanvasGuide(state.bookTarget, state.skinId).width, Math.max(...points.map(({ x }) => x)) + NODE_SIZE)),
        height: Math.min(4096, Math.max(page.height, Math.max(...points.map(({ y }) => y)) + NODE_SIZE)),
      };
      if (!canPlace(points, occupied, size)) return false;
      addNodes({ ...state, config: resizePageConfig(state, size.width, size.height, { x: 0, y: 0 }) }, points, parent?.id, true);
      return true;
    },
    addFork(after, columnStep, rowStep) {
      const state = get();
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      const occupied = pageQuests(state);
      const parent = occupied.find(quest => quest.id === after);
      const campaign = state.config.campaigns.find(entry => entry.id === state.campaignId);
      if (!page || !parent || !campaign) return false;
      const x = parent.x + columnStep;
      const minY = state.skinId === "journal" ? 22 : 0;
      // Above and below the parent when there is room, else the nearest free pair of rows. A full page grows
      // to the right and down, as it does when a node is dragged past its edge.
      const rows = [[-1, 1], [0, 1], [-1, 0], [1, 2], [-2, -1], [2, 3], [-3, -2]];
      for (const grow of [false, true]) for (const pair of rows) {
        const points = pair.map(row => ({ x, y: parent.y + row * rowStep }));
        const size = grow ? { width: Math.max(page.width, x + NODE_SIZE), height: Math.max(page.height, points[1].y + NODE_SIZE) } : page;
        if (points[0].y < minY || size.width > 4096 || size.height > 4096 || !canPlace(points, occupied, size)) continue;
        const config = grow ? mapPages(state.config, state.campaignId, state.chapterId, entry =>
          entry.id === state.pageId ? { ...entry, width: size.width, height: size.height } : entry) : state.config;
        addNodes({ ...state, config }, points, parent.id, false, newExclusiveGroup(campaign));
        return true;
      }
      return false;
    },
    setExclusive(ids, group) {
      const state = get();
      const campaign = state.config.campaigns.find(entry => entry.id === state.campaignId);
      if (!campaign || !ids.length) return;
      const target = group === null ? undefined : group ?? newExclusiveGroup(campaign);
      commit(mapQuests(state.config, state.campaignId, quest => {
        if (!ids.includes(quest.id)) return quest;
        const next = { ...quest };
        if (target) next.exclusiveGroup = target;
        else delete next.exclusiveGroup;
        return next;
      }), state.lang);
    },
    copyNodes() {
      const state = get();
      const ids = selectedIds(state.selection);
      const nodes = pageQuests(state).filter((quest) => ids.includes(quest.id));
      if (!nodes.length) return;
      const edges = currentEdges(state).filter((edge) => ids.includes(edge.from) && ids.includes(edge.to));
      // A pasted quest is a new one, shown only where it was pasted.
      set({ clipboard: structuredClone({ nodes: nodes.map(({ link: _, links: __, ...node }) => node), edges, lang: state.lang,
        source: { projectId: state.projectId, campaignId: state.campaignId } }) });
    },
    pasteNodes(withDependencies = true) {
      const state = get();
      const clip = state.clipboard;
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      if (!clip || !page) return false;
      if (clip.nodes.some(({ completionSound: ref }) => ref?.source === "imported" &&
        (!ref.id || !state.config.soundAssets?.[ref.id]))) return false;
      const points = pastePoints(clip.nodes, pageQuests(state), page);
      if (!points) return false;
      const used = reservedQuestIds(state);
      const ids = new Map(clip.nodes.map((node) => {
        const id = newQuestId(state, used);
        used.add(id);
        return [node.id, id];
      }));
      const lang = cloneLang(state.lang);
      const nodes = points.map((node) => {
        const id = ids.get(node.id)!;
        const prefix = `tzgq.campaign.${state.campaignId}.${id}`;
        const copyText = (old: string, key: string) => {
          for (const [locale, bucket] of Object.entries(clip.lang)) {
            if (Object.hasOwn(bucket, old)) (lang[locale] ??= {})[key] = bucket[old];
          }
          return key;
        };
        const copyKey = (old: string, suffix: string) => copyText(old, prefix + suffix);
        // Links between copied quests point to the copies, like their prerequisites.
        const copyLinks = (key: string) => {
          for (const bucket of Object.values(lang)) if (bucket?.[key]) bucket[key] = remapLinks(bucket[key], target => ids.get(target));
          return key;
        };
        const copyReward = <T extends { textKey?: string }>(entry: T, suffix: string) =>
          entry.textKey ? { ...entry, textKey: copyKey(entry.textKey, suffix) } : entry;
        return {
          ...remapGroups(node, dep => withDependencies ? ids.get(dep) : undefined), id, chapterId: state.chapterId, pageId: state.pageId,
          titleKey: copyKey(node.titleKey, ""), descriptionKey: copyLinks(copyKey(node.descriptionKey, "_desc")),
          ...(node.toast ? { toast: { ...(node.toast.headingKey ? { headingKey: copyKey(node.toast.headingKey, toastSuffix.headingKey) } : {}),
            ...(node.toast.nameKey ? { nameKey: copyKey(node.toast.nameKey, toastSuffix.nameKey) } : {}) } } : {}),
          conditions: node.conditions.map((entry, index) => {
            if (!entry.textKey) return entry;
            if (!isConditionTextKey(entry.textKey)) return { ...entry, textKey: copyKey(entry.textKey, `_c${index}`) };
            const textKey = conditionTextKey(state.campaignId, id, entry.id);
            return { ...entry, textKey: copyText(entry.textKey, textKey) };
          }),
          ...(node.recipes ? { recipes: node.recipes.map((recipe, index) => {
            const cell = (entry: RecipeCell | null, slot: string) => entry?.textKey ? { ...entry, textKey: copyKey(entry.textKey, `_recipe${index}_${slot}`) } : entry;
            return { ...recipe, ...(recipe.textKey ? { textKey: copyKey(recipe.textKey, `_recipe${index}_text`) } : {}), inputs: recipe.inputs.map((entry, i) => cell(entry, String(i))),
              ...(recipe.ways ? { ways: recipe.ways.map((inputs, way) => inputs.map((entry, i) => cell(entry, `${way + 1}_${i}`))) } : {}), output: cell(recipe.output, "output"),
              ...(recipe.moreOutputs ? { moreOutputs: recipe.moreOutputs.map((entry, i) => cell(entry, `output${i + 1}`)) } : {}),
              ...(recipe.fluids ? { fluids: recipe.fluids.map((fluid, i) => fluid?.textKey ? { ...fluid, textKey: copyKey(fluid.textKey, `_recipe${index}_fluid${i}`) } : fluid) } : {}) };
          }) } : {}),
          ...(node.structures ? { structures: node.structures.map((part, index) => ({ ...part,
            ...(part.titleKey ? { titleKey: copyKey(part.titleKey, `_structure${index}_title`) } : {}), ...(part.textKey ? { textKey: copyKey(part.textKey, `_structure${index}_text`) } : {}) })) } : {}),
          rewards: node.rewards.map((entry, index) => {
            const suffix = `_r${index}`;
            const reward = copyReward(entry, suffix);
            if (reward.type === "choice") return { ...reward,
              options: reward.options.map((option, i) => copyReward(option, `${suffix}_${i}`)) };
            if (reward.type === "random") return { ...reward, pool: reward.pool.map((item, i) => ({
              ...item, reward: copyReward(item.reward, `${suffix}_${i}`),
            })) };
            return reward;
          }),
        };
      });
      const dx = points[0].x - clip.nodes[0].x;
      const dy = points[0].y - clip.nodes[0].y;
      // Copies of quests that shared a group form a group of their own; a lone copy joins none.
      const target = state.config.campaigns.find(entry => entry.id === state.campaignId);
      const groups = new Map<string, string>();
      for (const node of nodes) {
        const group = node.exclusiveGroup;
        if (!group) continue;
        if (!target || nodes.filter(other => other === node || other.exclusiveGroup === group).length < 2) { delete node.exclusiveGroup; continue; }
        if (!groups.has(group)) groups.set(group, newExclusiveGroup(target, groups.values()));
      }
      for (const node of nodes) if (node.exclusiveGroup) node.exclusiveGroup = groups.get(node.exclusiveGroup);
      const edges = clip.edges.filter(edge => withDependencies || edge.decorative).map(edge => ({
        ...edge,
        from: ids.get(edge.from)!, to: ids.get(edge.to)!,
        ...(edge.waypoints ? { waypoints: edge.waypoints.map(({ x, y }) => ({ x: x + dx, y: y + dy })) } : {}),
      }));
      const selection: Selection = nodes.length === 1 ? { kind: "quest", id: nodes[0].id } : { kind: "quests", ids: nodes.map(({ id }) => id) };
      commit(appendNodes(state, nodes, edges), lang, { selection });
      return true;
    },
    linkable() {
      const { clipboard, projectId, campaignId, ...state } = get();
      if (!clipboard || clipboard.source.projectId !== projectId || clipboard.source.campaignId !== campaignId) return [];
      const quests = new Map(currentQuests(state.config, campaignId).map(quest => [quest.id, quest]));
      return clipboard.nodes.filter(({ id }) => { const quest = quests.get(id); return quest && !nodeAt(quest, state.chapterId, state.pageId); });
    },
    pasteLinks() {
      const state = get();
      return state.addLinks(state.linkable());
    },
    addLinks(nodes, target, at) {
      const state = get();
      const place = { campaignId: state.campaignId, chapterId: target?.chapterId ?? state.chapterId, pageId: target?.pageId ?? state.pageId };
      const page = currentPage(state.config, place.campaignId, place.chapterId, place.pageId);
      const quests = currentQuests(state.config, place.campaignId);
      const fresh = nodes.filter(({ id }) => { const quest = quests.find(entry => entry.id === id); return quest && !nodeAt(quest, place.chapterId, place.pageId); });
      if (!page || !fresh.length) return false;
      const occupied = pageQuests({ ...state, ...place });
      let config = state.config;
      let points: { x: number; y: number }[] | undefined;
      if (at && fresh.length === 1) {
        const fit = placementInBook({ ...state, ...place }, page, { ...fresh[0], ...at });
        if (!fit || occupied.some(node => boxesOverlap(node, { ...fresh[0], ...at }))) return false;
        config = fit.config;
        points = [fit];
      } else points = pastePoints(fresh as Quest[], occupied, page);
      if (!points) {
        // A full page grows down, as it does when a node is dragged past its edge.
        const tops = fresh.map(({ y }) => y);
        const height = Math.min(4096, page.height + Math.max(...tops) - Math.min(...tops) + NODE_SIZE * 3);
        points = pastePoints(fresh as Quest[], occupied, { width: page.width, height });
        if (!points) return false;
        const bottom = Math.ceil(pageContentBounds(points as Quest[])!.bottom + 8);
        config = mapPages(config, place.campaignId, place.chapterId, entry => entry.id === place.pageId ? { ...entry, height: Math.max(entry.height, Math.min(height, bottom)) } : entry);
      }
      const spots = points;
      config = mapQuests(config, place.campaignId, quest => {
        const index = fresh.findIndex(({ id }) => id === quest.id);
        if (index < 0) return quest;
        const { shape, frameSize } = fresh[index];
        return withLinks(quest, [...quest.links ?? [], { chapterId: place.chapterId, pageId: place.pageId, x: Math.round(spots[index].x), y: Math.round(spots[index].y),
          // Only what differs from the quest is kept, so later changes to its shape carry over.
          ...(shape !== quest.shape && shape ? { shape } : {}), ...(frameSize !== quest.frameSize && frameSize ? { frameSize } : {}) }]);
      });
      // Prerequisites that now have both ends on the page get their line.
      const known = page.edges && new Set(page.edges.map(edge => `${edge.from}>${edge.to}`));
      if (known) config = writeEdges(config, place.campaignId, place.chapterId, place.pageId, [
        ...currentPage(config, place.campaignId, place.chapterId, place.pageId)!.edges!,
        ...samePageDepEdges(config, place.campaignId, place.chapterId, place.pageId).filter(edge => !known.has(`${edge.from}>${edge.to}`))]);
      const ids = fresh.map(({ id }) => id);
      commit(config, state.lang, { ...(place.pageId !== state.pageId || place.chapterId !== state.chapterId ? resetCamera : {}), chapterId: place.chapterId, pageId: place.pageId,
        selection: ids.length === 1 ? { kind: "quest", id: ids[0] } : { kind: "quests", ids } });
      return true;
    },
    updateLink(id, patch) {
      const state = get();
      commit(mapQuests(state.config, state.campaignId, quest => {
        const link = quest.id === id ? linkAt(quest, state.chapterId, state.pageId) : undefined;
        if (!link) return quest;
        const { hideUntilOriginal: _, ...rest } = link;
        return withLinks(quest, quest.links!.map(entry => entry === link ? { ...rest, ...(patch.hideUntilOriginal ? { hideUntilOriginal: true as const } : {}) } : entry));
      }), state.lang);
    },
    arrangeNodes(axis, distribute) {
      const state = get();
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      const ids = selectedIds(state.selection);
      const quests = pageQuests(state);
      const nodes = arrangePoints(quests.filter(({ id }) => ids.includes(id)), axis, distribute);
      if (!page || nodes.length < (distribute ? 3 : 2) || !canPlace(nodes, quests.filter(({ id }) => !ids.includes(id)), page)) return false;
      const byId = new Map(nodes.map((node) => [node.id, node]));
      commit(placeNodes(state.config, state, ({ id }) => { const node = byId.get(id); return node && { x: node.x, y: node.y }; }), state.lang);
      return true;
    },
    dropTree(source, target, position) {
      const state = get();
      const result = moveOutline(state.config, source, target, position, state.frozenQuestIds);
      if (!result) return false;
      const { config, transfer } = result;
      commit(config, state.lang, { ...treeState(state, config, transfer), selection: null }, undefined, false, transfer);
      return true;
    },
    reorder(kind, from, to, position) {
      const state = get();
      const move = <T extends { id: string }>(items: T[]) => {
        const source = items.findIndex(({ id }) => id === from);
        let target = items.findIndex(({ id }) => id === to);
        if (source < 0 || target < 0 || source === target) return items;
        const next = [...items];
        if (position) target += Number(position === "after") - Number(source < target);
        next.splice(target, 0, ...next.splice(source, 1));
        return next;
      };
      const config = kind === "campaign" ? { ...state.config, campaigns: move(state.config.campaigns) }
        : mapCampaign(state.config, state.campaignId, (campaign) => ({
          ...campaign,
          chapters: kind === "chapter"
            ? move([...campaign.chapters].sort((a, b) => a.order - b.order)).map((chapter, index) => ({ ...chapter, order: index + 1 }))
            : campaign.chapters.map((chapter) => chapter.id === state.chapterId ? { ...chapter, pages: move(chapter.pages) } : chapter),
        }));
      commit(config, state.lang);
    },
    zoom: 1,
    pan: { x: 0, y: 0 },
    preview: "derived",
    display: "graph",
    history: [{ config: loadSampleConfig(), lang: sampleLang }],
    historyIndex: 0,
    publicAssets: false,
    blobCount: 0,
    iconUrls: {},
    soundFiles: {},
    backgroundFiles: {},
    backgroundUrls: {},
    backgroundSizes: {},
    backgroundUnlocked: false,
    itemNames: {},
    importedResources: {},
    setAddonDependencyMode(addonDependencyMode) {
      const { config, lang } = get();
      if ((config.addonDependencyMode ?? "optional") !== addonDependencyMode) commit({ ...config, addonDependencyMode }, lang);
    },
    setMissingChapterPolicy(missingChapterPolicy) {
      const { config, lang } = get();
      if ((config.missingChapterPolicy ?? "satisfied") !== missingChapterPolicy) commit({ ...config, missingChapterPolicy }, lang);
    },
    packCatalog: { packs: [], legacyAddons: [], removedIds: [] },
    removeImportedPack(id) {
      changePackCatalog(removePack(get().packCatalog, id));
    },
    packFiles: [],
    async boot() {
      if (booting) return booting;
      booting = bootOnce();
      return booting;
    },
    dismissGuide() {
      set({ dismissedGuide: true, guide: false });
      scheduleProject();
    },
    async selectProject(id) {
      const row = await db.projects.get(id);
      if (!row) return;
      const loaded = loadOrKeep(row, null);
      if (loaded.corrupt || !loaded.project) {
        set({ soundFiles: {}, corrupt: loaded.corrupt ?? JSON.stringify(row), corruptReason: loaded.error, projectId: id, name: row.name });
        return;
      }
      const session = await db.sessions.get(id);
      const { resources: importedResources, packFiles, needsUpgrade, ...packCatalog } = await readStoredCatalog((await db.blobs.get(`${id}:${MAIN_PACK_CATALOG}`))?.blob);
      if (needsUpgrade) savedCatalogs.delete(id);
      else savedCatalogs.set(id, new WeakRef(packCatalog));
      const { iconUrls, uploadedIconIds } = await readIconUrls(id, row.skinOverrides ?? {}, importedResources);
      const backgrounds = await readMediaState(id);
      const legacyNames = await readStoredItemNames((await db.blobs.get(`${id}:${ITEM_CATALOG}`))?.blob);
      const itemNames = { ...Object.fromEntries(Object.entries(legacyNames).filter(([key]) => !packCatalog.removedIds.includes(key))), ...importedNames(importedResources) };
      const blobCount = Object.keys(iconUrls).length;
      let restored;
      try {
        restored = readHistory(session, row.editorSchemaVersion);
      } catch (error) {
        set({ soundFiles: {}, corrupt: JSON.stringify({ project: row, session }), corruptReason: String(error), projectId: id, name: row.name });
        return;
      }
      if (row.editorSchemaVersion < EDITOR_SCHEMA_VERSION) pendingMigration.add(id);
      else pendingMigration.delete(id);
      const { history, missingCurrent } = restored;
      let { historyIndex } = restored;
      if (missingCurrent) {
        // Never silently roll back to a neighbour when the current entry was lost.
        const { config, lang } = loaded.project;
        const matches = (entry?: HistoryEntry) => entry && snapshot(entry.config, entry.lang) === snapshot(config, lang);
        if (matches(history[historyIndex - 1])) historyIndex--;
        else if (!matches(history[historyIndex])) {
          if (canRecord(config)) history.splice(historyIndex, 0, { config, lang });
          else {
            // Legacy blank selectors may be opened for editing, never replayed.
            history.length = 0;
            historyIndex = 0;
          }
        }
      }
      const { config, lang } = history[historyIndex] ?? loaded.project;
      const loc = firstLocation(config);
      set({
        corrupt: null, corruptReason: undefined,
        activeLayer: undefined, layerScope: undefined, backgroundUnlocked: false,
        projectId: id,
        name: row.name,
        config,
        lang,
        skinId: row.skinId === "prototype" ? "adrift" : row.skinId,
        skinOverrides: row.skinOverrides ?? {},
        identity: row.identity,
        automaticQuestIds: row.automaticQuestIds ?? [],
        questNaming: row.questNaming ?? {},
        frozenQuestIds: row.frozenQuestIds ?? (row.progressModeLocked ? questKeys(config) : []),
        grantStarterBook: row.grantStarterBook ?? true,
        animateIconSequences: row.animateIconSequences ?? true,
        edgeWidth: row.edgeWidth ?? STROKE,
        bookTarget: row.bookTarget ?? DESKTOP_TARGET,
        appearancePresets: row.appearancePresets ?? [],
        entityVisibility: row.entityVisibility ?? {},
        progressModeLocked: row.progressModeLocked,
        lockedModes: row.lockedModes ?? {},
        dismissedGuide: row.dismissedGuide,
        campaignId: session?.campaignId || loc.campaignId,
        chapterId: session?.chapterId || loc.chapterId,
        pageId: session?.pageId || loc.pageId,
        zoom: session?.zoom ?? 1,
        pan: { x: session?.panX ?? 0, y: session?.panY ?? 0 },
        preview: (session?.preview as PreviewMode) || "derived",
        display: session?.display ?? "graph",
        locale: session?.locale ?? get().locale,
        selection: typeof session?.selection === "string" ? { kind: "quest", id: session.selection } : session?.selection ?? null,
        history, historyIndex,
        blobCount,
        iconUrls: replaceIconUrls(get().iconUrls, iconUrls),
        ...replaceBackgrounds(get().backgroundUrls, backgrounds),
        uploadedIconIds,
        itemNames,
        importedResources, packFiles, packCatalog,
        guide: shouldShowImportGuide({ dismissed: row.dismissedGuide, blobCount, publicAssets: get().publicAssets }),
      });
    },
    async createProject(name, template = "sample", sourceLocale = get().siteLocale) {
      const { siteLocale } = get();
      name ??= defaultText(template === "blank" ? "project" : template, siteLocale);
      const id = crypto.randomUUID();
      if (template === "guide" || template === "guideSample") {
        const { guide, lang } = template === "guideSample" ? await guideSample() : newGuide(defaultLocales(sourceLocale));
        await db.projects.add({ ...rowFrom(id, name, { schemaVersion: 2, campaigns: [], guide }, lang), bookTarget: FULL_TARGET });
        set({ projects: [...get().projects, { id, name, updatedAt: Date.now() }] });
        await get().selectProject(id);
        if (get().projectId === id) get().setLocale(sourceLocale);
        return;
      }
      const titleKey = "tzgq.campaign.main.title";
      const chapterKey = "tzgq.campaign.main.start";
      const config: QuestConfig = template === "sample" ? loadSampleConfig() : {
        schemaVersion: 2,
        campaigns: [{
          id: "main", titleKey, progressMode: "solo", quests: [],
          chapters: [{ id: "start", titleKey: chapterKey, icon: "book", order: 1,
            pages: [{ id: "page_1", ...defaultPageSize(FULL_TARGET) }] }],
        }],
      };
      for (const campaign of config.campaigns) for (const chapter of campaign.chapters) {
        for (const page of chapter.pages) page.titleKey ??= newPageTitleKey(config, campaign.id, chapter.id, page.id);
      }
      config.sounds = { questComplete: { source: "vanilla", id: "random.orb" } };
      const lang = template === "sample" ? sampleLang : Object.fromEntries(defaultLocales(sourceLocale).map(locale => [
        locale, { [titleKey]: defaultText("book", locale), [chapterKey]: defaultText("chapter", locale) },
      ]));
      await db.projects.add({ ...rowFrom(id, name, config, lang), bookTarget: FULL_TARGET });
      set({ projects: [...get().projects, { id, name, updatedAt: Date.now() }] });
      await get().selectProject(id);
      if (get().projectId === id) get().setLocale(sourceLocale);
    },
    async duplicate(sourceId = get().projectId ?? undefined) {
      if (!sourceId) return;
      const { project, blobs } = await projectSource(sourceId);
      const id = crypto.randomUUID();
      const copied = duplicateProject(modeOf(project));
      const name = defaultText("copy", get().siteLocale, { name: project.name });
      const row = {
        ...rowFrom(id, name, copied.config, project.lang),
        ...copied,
        skinId: project.skinId,
        edgeWidth: project.edgeWidth,
        bookTarget: project.bookTarget,
        skinOverrides: project.skinOverrides,
        entityVisibility: project.entityVisibility,
        automaticQuestIds: project.automaticQuestIds,
        questNaming: project.questNaming,
        frozenQuestIds: project.frozenQuestIds,
        grantStarterBook: project.grantStarterBook,
        animateIconSequences: project.animateIconSequences,
        appearancePresets: project.appearancePresets,
      };
      await db.transaction("rw", db.projects, db.blobs, async () => {
        await db.projects.add(row);
        await db.blobs.bulkAdd(blobs.filter(b => currentSound(copied.config, b.logicalId)).map(({ logicalId, blob }) => ({
          id: `${id}:${logicalId}`, projectId: id, logicalId, blob,
        })));
      });
      set(state => ({ projects: [...state.projects, { id, name, updatedAt: row.updatedAt }] }));
    },
    async removeProject(id = get().projectId ?? undefined) {
      if (!id) return;
      await waitForProjectSave(id);
      await db.transaction("rw", [db.projects, db.sessions, db.blobs, db.comparisons, db.packUi], async () => {
        await db.projects.delete(id);
        await db.sessions.delete(id);
        await db.blobs.where("projectId").equals(id).delete();
        await db.comparisons.delete(id);
        await db.packUi.where("projectId").equals(id).delete();
      });
      pendingMigration.delete(id);
      savedCatalogs.delete(id);
      projectRevisions.delete(id);
      const projects = get().projects.filter(project => project.id !== id);
      const saveStates = { ...get().saveStates };
      delete saveStates[id];
      set({ projects, saveStates });
      if (get().projectId !== id) return;
      if (projects.length) await get().selectProject(projects[0].id);
      else await get().createProject();
    },
    undo() {
      resizeGesture = undefined;
      const { history, historyIndex } = get();
      if (historyIndex <= 0) return;
      const index = historyIndex - 1;
      const change = packChanges.get(history[historyIndex]);
      if (change) applyPackCatalog(change.before);
      set({ historyIndex: index, config: history[index].config, lang: history[index].lang,
        ...treeState(get(), history[index].config, history[historyIndex].transfer, true),
        ...restoreNaming(get(), history[historyIndex].questRename, true) });
      void persistSession(get());
      scheduleProject();
    },
    redo() {
      resizeGesture = undefined;
      const { history, historyIndex } = get();
      if (historyIndex >= history.length - 1) return;
      const index = historyIndex + 1;
      const change = packChanges.get(history[index]);
      if (change) applyPackCatalog(change.after);
      set({ historyIndex: index, config: history[index].config, lang: history[index].lang,
        ...treeState(get(), history[index].config, history[index].transfer),
        ...restoreNaming(get(), history[index].questRename, false) });
      void persistSession(get());
      scheduleProject();
    },
    setPreview(preview) {
      set({ preview });
      void persistSession(get());
    },
    setDisplay(display) {
      set({ display });
      void persistSession(get());
    },
    setZoom(zoom, pan) {
      set({ zoom, pan });
      void persistSession(get());
    },
    resetView() {
      set(resetCamera);
      void persistSession(get());
    },
    select(selection) {
      resizeGesture = undefined;
      set({ selection });
      void persistSession(get());
    },
    openPage(campaignId, chapterId, pageId) {
      resizeGesture = undefined;
      const current = get();
      const changed = current.campaignId !== campaignId || current.chapterId !== chapterId || current.pageId !== pageId;
      set({ campaignId, chapterId, pageId, selection: null, placementMessage: "", ...(changed ? resetCamera : {}) });
      void persistSession(get());
    },
    dragPreview: null,
    setDragPreview(dragPreview) { set({ dragPreview }); },
    finishDrag(): Point | undefined {
      const state = get();
      const draft = state.dragPreview;
      if (!draft) return;
      set({ dragPreview: null });
      if (draft.kind === "waypoint") {
        state.setWaypoint(draft.edge, draft.index, draft.point.x, draft.point.y);
        return;
      }
      const { config, campaignId, chapterId, pageId } = state;
      const page = currentPage(config, campaignId, chapterId, pageId);
      if (!page || (!draft.delta.x && !draft.delta.y)) return;
      const quests = pageQuests(state);
      const moving = quests.filter(quest => Object.hasOwn(draft.positions, quest.id))
        .map(quest => ({ ...quest, ...draft.positions[quest.id] }));
      if (!moving.length) return;
      const bounds = pageContentBounds(moving)!;
      const shift = { x: bounds.left < 0 ? Math.ceil(8 - bounds.left) : 0, y: bounds.top < 0 ? Math.ceil(8 - bounds.top) : 0 };
      const right = bounds.right + shift.x;
      const bottom = bounds.bottom + shift.y;
      const baseWidth = page.width + shift.x;
      const baseHeight = page.height + shift.y;
      const width = right > baseWidth ? Math.ceil(right + 8) : baseWidth;
      const height = bottom > baseHeight ? Math.ceil(bottom + 8) : baseHeight;
      const occupied = quests.filter(quest => !Object.hasOwn(draft.positions, quest.id));
      const translate = (quest: Quest) => ({ ...quest, x: quest.x + shift.x, y: quest.y + shift.y });
      const shifted = moving.map(translate);
      // Fixed-width targets still allow an intentional overflow for the width validator to report.
      if (width > 4096 || height > 4096 || !canPlace(shifted, occupied.map(translate), { width: Math.max(width, right), height })) {
        state.notifyPlacement();
        return;
      }
      // Pages scroll vertically, so only width is capped: a drag may not widen the content
      // past the fixed device guide. Pages that were already wider keep their width.
      const guide = visibleCanvasGuide(state.bookTarget, state.skinId);
      const spanOf = (nodes: readonly Quest[]) => {
        const box = pageContentBounds(nodes);
        return box ? box.right - box.left : 0;
      };
      const span = spanOf([...shifted, ...occupied.map(translate)]);
      if (span > guide.width && span > spanOf(quests)) {
        state.notifyTooWide(guide.width);
        return;
      }
      const resized = width === page.width && height === page.height && !shift.x && !shift.y ? config :
        resizePageConfig(state, width, height, shift);
      const byId = new Map(shifted.map(quest => [quest.id, quest]));
      commit(placeNodes(resized, state, ({ id }) => { const node = byId.get(id); return node && { x: node.x, y: node.y }; }), state.lang);
      return shift;
    },
    moveQuest(id, x, y) {
      const { config, campaignId, chapterId, pageId } = get();
      const quests = pageQuests(get());
      const page = currentPage(config, campaignId, chapterId, pageId);
      if (!page) return false;
      const nx = Math.round(x);
      const ny = Math.round(y);
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) return false;
      const target = quests.find(quest => quest.id === id);
      if (!target) return false;
      const moved = { ...target, x: nx, y: ny };
      const fit = placementInBook(get(), page, moved);
      if (!fit || quests.some(quest => quest.id !== id && boxesOverlap(quest, moved))) {
        get().notifyPlacement();
        return false;
      }
      commit(placeNodes(fit.config, get(), node => node.id === id ? { x: fit.x, y: fit.y } : undefined), get().lang);
      return true;
    },
    nudge(dx, dy) {
      const selection = get().selection;
      if (selection?.kind !== "quest") return;
      const quest = pageQuests(get()).find(({ id }) => id === selection.id);
      if (!quest) return;
      get().moveQuest(quest.id, quest.x + dx, quest.y + dy);
    },
    addQuestToPage() {
      const state = get();
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      if (!page) return;
      const occupied = pageQuests(state);
      const spots = (from: number, to: number) => {
        const points: Point[] = [];
        for (let y = from; y <= to; y += JOURNAL_ROW_STEP)
          for (let x = NODE_HALF; x <= page.width - NODE_HALF; x += JOURNAL_COLUMN_STEP) points.push({ x, y });
        return points;
      };
      const free = spots(JOURNAL_NODE_MIN_Y, page.height - NODE_HALF).find(point => canPlace([point], occupied, page));
      const spot = free ?? { x: Math.min(NODE_HALF, page.width / 2),
        y: Math.ceil(Math.max(JOURNAL_NODE_MIN_Y, ...occupied.map(quest => quest.y + frameSize(quest) / 2 + NODE_HALF + 4))) };
      const height = Math.max(page.height, spot.y + NODE_HALF);
      addNodes(free ? state : { ...state, config: resizePageConfig(state, page.width, height, { x: 0, y: 0 }) }, [spot], undefined, false);
      const selection = get().selection;
      return selection?.kind === "quest" ? selection.id : undefined;
    },
    addQuest(x, y, condition = { id: "confirm", type: "checkmark" }) {
      const state = get();
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      if (!page) return;
      const id = newQuestId(state, reservedQuestIds(state));
      const titleKey = `tzgq.campaign.${state.campaignId}.${id}`;
      const descriptionKey = `${titleKey}_desc`;
      const quest: Quest = {
        id, chapterId: state.chapterId, pageId: state.pageId,
        x: Math.round(x),
        y: Math.round(y),
        titleKey, descriptionKey, icon: "book", shape: "circle", deps: [], depMode: "all",
        conditions: [condition], rewards: [],
      };
      const fit = placementInBook(state, page, quest);
      if (!fit || pageQuests(state).some(existing => boxesOverlap(existing, quest))) {
        state.notifyPlacement();
        return;
      }
      const config = {
        ...fit.config,
        campaigns: fit.config.campaigns.map((campaign) => campaign.id === state.campaignId ?
          { ...campaign, quests: [...campaign.quests, { ...quest, x: fit.x, y: fit.y }] } : campaign),
      };
      const lang = cloneLang(state.lang);
      for (const locale of defaultLocales(state.siteLocale)) {
        const bucket = lang[locale] ??= {};
        bucket[titleKey] = id;
        bucket[descriptionKey] = defaultText("description", locale);
      }
      commit(config, lang, { selection: { kind: "quest", id }, automaticQuestIds: followNewQuests(state, [id]),
        questNaming: { ...state.questNaming, [`${state.campaignId}/${id}`]: {} } });
      return id;
    },
    setDepRow(fromId, toId, unlock, display) {
      const state = get();
      const next = updateDependency(state, fromId, toId, unlock, display);
      if (next !== state.config) commit(next, state.lang);
    },
    addDep(fromId, toId) {
      const state = get();
      const next = updateDependency(state, fromId, toId, true);
      if (next === state.config) return;
      const linked = pageQuests(state).some(node => node.id === toId && node.link);
      commit(next, state.lang, linked ? { placementMessage: message(state.siteLocale, "ui.link.depends") } : {});
    },
    removeDep(fromId, toId) {
      const state = get();
      const next = updateDependency(state, fromId, toId, false);
      if (next !== state.config) commit(next, state.lang);
    },
    clearWaypoints(index) {
      const state = get();
      const { config, campaignId, chapterId, pageId } = state;
      const edges = pageEdges(config, campaignId, chapterId, pageId);
      if (!edges[index]?.waypoints?.length) return;
      commit(writeEdges(config, campaignId, chapterId, pageId, edges.map((edge, i) =>
        i === index ? { ...edge, waypoints: [] } : edge)), state.lang);
    },
    deleteTreeEntry(kind) {
      const state = get();
      const { campaignId, chapterId, pageId } = state;
      const campaign = state.config.campaigns.find(entry => entry.id === campaignId);
      const chapter = campaign?.chapters.find(entry => entry.id === chapterId);
      if (!campaign || !chapter || (kind === "chapter" ? campaign.chapters.length < 2 : chapter.pages.length < 2)) return;
      const removed = new Set(campaign.quests.filter(quest => quest.chapterId === chapterId &&
        (kind === "chapter" || quest.pageId === pageId)).map(quest => quest.id));
      const chapters = campaign.chapters.filter(entry => kind !== "chapter" || entry.id !== chapterId).map(entry => ({
        ...entry, pages: entry.pages.filter(page => kind !== "page" || entry.id !== chapterId || page.id !== pageId)
          .map(page => page.edges ? { ...page, edges: page.edges.filter(edge => !removed.has(edge.from) && !removed.has(edge.to)) } : page),
      }));
      const nextChapter = chapters.find(entry => entry.id === chapterId) ?? chapters[0];
      const config = mapCampaign(state.config, campaignId, entry => ({
        ...entry, chapters, quests: entry.quests.filter(quest => !removed.has(quest.id))
          .map(quest => pruneLinks({ chapters }, remapGroups(quest, dep => removed.has(dep) ? undefined : dep))),
      }));
      const lang = removeUnusedText(state, config);
      commit(config, lang, { chapterId: nextChapter.id, pageId: nextChapter.pages[0].id, selection: null });
    },
    toggleEdge(index, flag) {
      const state = get();
      const edges = currentEdges(state);
      const edge = edges[index];
      if (!edge || (flag === "hidden" && edge.decorative && !edge.hidden)) return;
      const changed = { ...edge };
      let next = state.config;
      if (flag === "decorative") {
        next = updateDependency(state, edge.from, edge.to, !!edge.decorative);
        if (edge.decorative && !currentQuests(next, state.campaignId).find(q => q.id === edge.to)?.deps.includes(edge.from)) {
          set({ placementMessage: message(state.siteLocale, "validation.circularDependencyP0", { p0: edge.from + " → " + edge.to }) });
          return;
        }
        delete changed.hidden;
      }
      if (edge[flag]) delete changed[flag];
      else changed[flag] = true;
      commit(writeEdges(next, state.campaignId, state.chapterId, state.pageId,
        edges.map((e, i) => i === index ? changed : e)), state.lang);
    },
    setEdgeRoute(index, route) {
      const state = get();
      const edges = pageEdges(state.config, state.campaignId, state.chapterId, state.pageId)
        .map((edge, i) => i === index ? { ...edge, route } : edge);
      commit(writeEdges(state.config, state.campaignId, state.chapterId, state.pageId, edges), state.lang,
        { selection: { kind: "edge", index } });
    },
    insertWaypoint(edgeIndex, point) {
      const state = get();
      const { config, campaignId, chapterId, pageId } = state;
      const edges = pageEdges(config, campaignId, chapterId, pageId);
      const edge = edges[edgeIndex];
      if (!edge) return;
      const quests = pageQuests(state);
      const waypointIndices: number[] = [];
      const points = edgePolyline(quests, edge, state.skinId, edges, waypointIndices, state.edgeWidth);
      if (points.length < 2) return;
      const manual = edge.route === "manual" || (!edge.route && !!edge.waypoints?.length);
      const waypoints = manual ? [...(edge.waypoints ?? [])] : points.slice(1, -1);
      const segment = nearestSegment(points, point);
      waypoints.splice(manual ? waypointIndices[segment] : segment, 0, { x: Math.round(point.x), y: Math.round(point.y) });
      const next = edges.map((other, index) => index === edgeIndex ? { ...edge, route: "manual" as const, waypoints } : other);
      commit(writeEdges(config, campaignId, chapterId, pageId, next), state.lang, { selection: { kind: "edge", index: edgeIndex } });
    },
    removeWaypoint(edgeIndex, waypointIndex) {
      const state = get();
      const { config, campaignId, chapterId, pageId } = state;
      const edges = pageEdges(config, campaignId, chapterId, pageId);
      const edge = edges[edgeIndex];
      if (!edge?.waypoints?.[waypointIndex]) return;
      const waypoints = edge.waypoints.filter((_, index) => index !== waypointIndex);
      const next = edges.map((other, index) => index === edgeIndex ? { ...edge, route: "manual" as const, waypoints } : other);
      commit(writeEdges(config, campaignId, chapterId, pageId, next), state.lang, { selection: { kind: "edge", index: edgeIndex } });
    },
    setWaypoint(edgeIndex, waypointIndex, x, y) {
      const state = get();
      const existing = currentPage(state.config, state.campaignId, state.chapterId, state.pageId)?.edges
        ?? pageEdges(state.config, state.campaignId, state.chapterId, state.pageId);
      const edges = existing.map((edge, index) => {
        if (index !== edgeIndex) return edge;
        const waypoints = [...(edge.waypoints ?? [])];
        const point = { x: Math.round(x), y: Math.round(y) };
        if (waypointIndex >= waypoints.length) waypoints.push(point);
        else waypoints[waypointIndex] = point;
        return { ...edge, route: "manual" as const, waypoints };
      });
      commit(writeEdges(state.config, state.campaignId, state.chapterId, state.pageId, edges), state.lang, { selection: { kind: "edge", index: edgeIndex } });
    },
    resizeSelectedNodes(steps, now = Date.now()) {
      const state = get();
      const ids = [...selectedIds(state.selection)].sort();
      if (!ids.length || !Number.isInteger(steps) || !steps) return false;
      const selected = pageQuests(state).filter(({ id }) => ids.includes(id));
      if (!selected.length) return false;
      const key = JSON.stringify([state.projectId, state.campaignId, state.chapterId, state.pageId, ids]);
      const merge = resizeGesture?.key === key && resizeGesture.history === state.history &&
        state.historyIndex === state.history.length - 1 && now >= resizeGesture.time && now - resizeGesture.time <= NODE_RESIZE_GAP_MS;
      const sizes = selected.map(quest => Math.max(20, Math.min(64, frameSize(quest) + steps * 2)));
      const changes = new Map(selected.flatMap((quest, index) =>
        sizes[index] === frameSize(quest) ? [] : [[quest.id, sizes[index]] as const]));
      if (changes.size) {
        const config = placeNodes(state.config, state, ({ id }) => changes.has(id) ? { frameSize: changes.get(id) } : undefined);
        commit(config, state.lang, {}, undefined, merge);
      }
      if (changes.size || merge) resizeGesture = { time: now, key, history: get().history };
      return true;
    },
    async updateQuest(id, patch, initialResource = false) {
      const state = get();
      const { campaignId } = state;
      const quest = currentQuests(state.config, campaignId).find(entry => entry.id === id);
      if (!quest) return;
      // On a page that links to the quest, position, shape and size belong to the link.
      const placement = linkAt(quest, state.chapterId, state.pageId) &&
        Object.entries(patch).filter(([field]) => field === "x" || field === "y" || field === "shape" || field === "frameSize");
      if (placement?.length) {
        const { x: _x, y: _y, shape: _shape, frameSize: _frameSize, ...rest } = patch;
        patch = { ...rest, links: placeNode(quest, state.chapterId, state.pageId, Object.fromEntries(placement)).links };
      }
      const key = `${campaignId}/${id}`;
      const naming = state.questNaming[key];
      const nextNaming = naming && patch.icon !== undefined ? { ...naming, iconEdited: true } : naming;
      const old = quest.conditions[0] && entryTarget(quest.conditions[0]);
      const target = patch.conditions?.[0] && entryTarget(patch.conditions[0]);
      const targetResource = naming && target
        ? describeResource(target.kind, target.id, { lang: state.lang, itemNames: state.itemNames, locale: "zh_CN" }, state.iconUrls, getReleaseArt(), state.uploadedIconIds)
        : undefined;
      const automaticTitle = targetResource && target && (initialResource || target.id !== old?.id || target.kind !== old.kind) &&
        !nextNaming?.titleEdited ? targetResource : undefined;
      const locale = state.siteLocale;
      const localize = automaticTitle && target && !baseLocales.some(id => id === locale) && target.id.startsWith("minecraft:");
      const [slug, localized] = automaticTitle ? await Promise.all([
        automaticTitle && followsQuestTitle(state, key) ? questSlug(automaticTitle.zh_CN || automaticTitle.en_US) : undefined,
        localize ? localizedTargetName(locale, target) : undefined,
      ]) : [];
      const current = get();
      if (current.projectId !== state.projectId || current.campaignId !== campaignId ||
          currentQuests(current.config, campaignId).find(entry => entry.id === id) !== quest) return;
      const liveNaming = current.questNaming[key];
      const applyTitle = automaticTitle && !liveNaming?.titleEdited;
      const first = patch.conditions?.[0];
      let icon: string | undefined;
      if (first && liveNaming && !liveNaming.iconEdited && patch.icon === undefined) {
        const representative = conditionIconItem(first);
        const egg = target?.kind === "entity" ? target.id + "_spawn_egg" : undefined;
        if (egg && (VANILLA_ICONS[egg] || spawnEggTextures[egg] || releaseIcon(getReleaseArt(), egg) || current.iconUrls[egg])) {
          icon = egg;
        } else if (target?.kind === "item") {
          icon = targetResource?.icon || VANILLA_ICONS[target.id] || current.iconUrls[target.id] ? target.id : undefined;
        } else {
          icon = representative ?? (first.type === "interact_entity" ? "minecraft:emerald" :
            first.type === "reach_dimension" ? "minecraft:compass" : "book");
        }
      }
      const config = mapQuests(current.config, campaignId, entry => entry.id === id ? { ...entry, ...patch, ...(icon ? { icon } : {}) } : entry);
      const lang = applyTitle ? cloneLang(current.lang) : current.lang;
      if (applyTitle && target) {
        lang.en_US[quest.titleKey] = automaticTitle.en_US;
        lang.zh_CN[quest.titleKey] = automaticTitle.zh_CN;
        if (!baseLocales.some(id => id === locale)) {
          if (localized) (lang[locale] ??= {})[quest.titleKey] = localized;
          else if (lang[locale]) delete lang[locale][quest.titleKey];
        }
      }
      const extra = liveNaming && patch.icon !== undefined
        ? { questNaming: { ...current.questNaming, [key]: { ...liveNaming, iconEdited: true } } } : {};
      if (applyTitle && slug && followsQuestTitle(current, key)) {
        const used = reservedQuestIds(current);
        used.delete(id);
        const next = uniqueQuestSlug(slug, used, currentQuestIdLimit(current));
        const renamed = next !== id && renamedQuest({ ...current, config, lang, ...extra }, id, next, true);
        if (renamed) {
          commit(renamed.config, renamed.lang, renamed.extra, { campaignId, from: id, to: next });
          return;
        }
      }
      commit(config, patch.conditions || patch.rewards || "recipes" in patch || "structures" in patch ? removeUnusedText({ ...current, lang }, config) : lang, extra);
    },
    deleteSelection() {
      const state = get();
      const selection = state.selection;
      if (!selection) return;
      if (selection.kind === "edge") {
        const edges = currentEdges(state);
        const edge = edges[selection.index];
        if (!edge) return;
        const next = edge.decorative ? state.config : updateDependency(state, edge.from, edge.to, false);
        const config = writeEdges(next, state.campaignId, state.chapterId, state.pageId, edges.filter((_, i) => i !== selection.index));
        commit(config, state.lang, { selection: null });
        return;
      }
      const chosen = selectedIds(selection);
      if (!chosen.length) return;
      // Deleting a link leaves the quest, its prerequisites and its other links alone.
      const links = new Set(pageQuests(state).filter(node => node.link && chosen.includes(node.id)).map(node => node.id));
      const ids = chosen.filter(id => !links.has(id));
      const base = !links.size ? state.config : mapPages(mapQuests(state.config, state.campaignId, quest => !links.has(quest.id) ? quest :
        withLinks(quest, quest.links!.filter(link => !isAt(link, state.chapterId, state.pageId)))), state.campaignId, state.chapterId,
        page => page.id === state.pageId && page.edges ? { ...page, edges: page.edges.filter(edge => !links.has(edge.from) && !links.has(edge.to)) } : page);
      const config = mapCampaign(base, state.campaignId, (campaign) => ({
        ...campaign,
        quests: campaign.quests
          .filter((quest) => !ids.includes(quest.id))
          .map((quest) => remapGroups(quest, dep => ids.includes(dep) ? undefined : dep)),
        chapters: campaign.chapters.map((chapter) => ({
          ...chapter,
          pages: chapter.pages.map((page) => page.edges ? { ...page, edges: page.edges.filter((edge) => !ids.includes(edge.from) && !ids.includes(edge.to)) } : page),
        })),
      }));
      const count = currentQuests(base, state.campaignId).reduce((sum, quest) => sum + (ids.includes(quest.id) ? quest.links?.length ?? 0 : 0), 0);
      commit(config, removeUnusedText(state, config), { selection: null,
        ...(count ? { placementMessage: message(state.siteLocale, "ui.link.deleted", { count }) } : {}) });
    },
    setBounties(boards, strings) {
      const state = get();
      const { bounties: previous, ...config } = state.config;
      if (!boards.length && !previous) return;
      const next = boards.length ? { ...config, bounties: boards } : config;
      const lang = removeUnusedText(state, next);
      commit(next, mergeText(lang, strings));
    },
    saveStation(station, moves, strings) {
      const state = get();
      const stations = state.config.stations ?? [];
      const known = stations.some(entry => entry.id === station.id);
      const config = { ...mapRecipes(state.config, recipe => moveCells(recipe, station.id, moves)),
        stations: known ? stations.map(entry => entry.id === station.id ? station : entry) : [...stations, station] };
      commit(config, mergeText(removeUnusedText(state, config), strings));
      void dropUnusedBackgrounds(config);
    },
    deleteStation(id) {
      const state = get();
      const { stations = [], ...rest } = state.config;
      const left = stations.filter(station => station.id !== id);
      const config = left.length ? { ...rest, stations: left } : rest;
      commit(config, removeUnusedText(state, config));
    },
    setRecipes(id, recipes, strings) {
      const state = get();
      const config = mapQuests(state.config, state.campaignId, ({ recipes: previous, ...quest }) =>
        quest.id !== id ? { ...quest, ...(previous ? { recipes: previous } : {}) } : { ...quest, ...(recipes.length ? { recipes } : {}) });
      commit(config, mergeText(removeUnusedText(state, config), strings));
    },
    setStructures(id, structures, strings) {
      const state = get();
      const config = mapQuests(state.config, state.campaignId, quest => {
        if (quest.id !== id) return quest;
        const { structures: _previous, ...rest } = quest;
        return { ...rest, ...(structures.length ? { structures } : {}) };
      });
      commit(config, mergeText(removeUnusedText(state, config), strings));
    },
    async applyTranslations(expected, lang) {
      const state = get();
      const id = state.projectId;
      const check = () => {
        const now = get();
        if (!id || now.corrupt || now.projectId !== expected.projectId ||
            now.config !== expected.config || now.lang !== expected.lang || now.history !== state.history) {
          throw Error(message(state.siteLocale, "csv.conflict"));
        }
      };
      check();
      if (!id) return;
      if (!canRecord(state.config)) return;
      const history = pushHistory(state.history, state.historyIndex, state.config, lang);
      if (history.history === state.history) return;
      const next = { ...state, lang, ...history };
      // An older debounced save must not overwrite the accepted batch.
      const pending = projectTimers.get(id);
      clearTimeout(pending);
      projectTimers.delete(id);
      try {
        await db.transaction("rw", db.projects, db.sessions, db.blobs, async () => {
          check();
          if (!await db.projects.get(id)) throw Error(message(state.siteLocale, "csv.conflict"));
          await persistProject(next);
          await writeSession(next);
          check();
        });
      } catch (error) {
        if (pending && get().projectId === id && !projectTimers.has(id)) scheduleProject();
        throw error;
      }
      pendingMigration.delete(id);
      if (get().projectId === id && get().history === state.history) {
        set({ lang, ...history, saveStates: { ...get().saveStates, [id]: "saved" } });
      }
    },
    setLang(locale, key, value, draft = get()) {
      if (value === undefined && !draft.lang[locale]) return commit(draft.config, draft.lang);
      const strings = { ...draft.lang[locale] };
      if (value === undefined) delete strings[key];
      else strings[key] = value;
      commit(draft.config, { ...draft.lang, [locale]: strings });
    },
    async shortenQuestId(id) {
      const state = get();
      const { campaignId, projectId } = state;
      const campaign = state.config.campaigns.find(entry => entry.id === campaignId);
      const quest = campaign?.quests.find(entry => entry.id === id);
      if (!campaign || !quest || id.length <= questIdLimit(campaign)) return;
      const title = state.lang.zh_CN[quest.titleKey] || state.lang.en_US[quest.titleKey] || id;
      const slug = await questSlug(title);
      const current = get();
      if (current.projectId !== projectId || current.campaignId !== campaignId ||
          current.config.campaigns.find(entry => entry.id === campaignId) !== campaign) return;
      const used = reservedQuestIds(current);
      used.delete(id);
      current.rename("quest", id, uniqueQuestSlug(slug || id, used, questIdLimit(campaign)));
    },
    async setQuestTitle(questId, locale, title, automatic = false) {
      const state = get();
      const { campaignId, projectId } = state;
      const quest = currentQuests(state.config, campaignId).find(entry => entry.id === questId);
      if (!quest) return;
      const tracked = `${campaignId}/${questId}`;
      const naming = state.questNaming[tracked];
      if (automatic && naming?.titleEdited) return;
      if (!automatic && naming && !naming.titleEdited) {
        set({ questNaming: { ...state.questNaming, [tracked]: { ...naming, titleEdited: true } } });
        scheduleProject();
      }
      state.setLang(locale, quest.titleKey, title, get());
      if ((locale !== "en_US" && locale !== "zh_CN") || !followsQuestTitle(state, tracked) || (locale === "en_US" && state.lang.zh_CN[quest.titleKey]?.trim())) return;
      const slug = await questSlug(title);
      const current = get();
      if (!slug || current.projectId !== projectId || current.campaignId !== campaignId ||
          !followsQuestTitle(current, tracked) || current.lang[locale][quest.titleKey] !== title ||
          (locale === "en_US" && current.lang.zh_CN[quest.titleKey]?.trim())) return;
      const used = reservedQuestIds(current);
      used.delete(questId);
      current.rename("quest", questId, uniqueQuestSlug(slug, used, currentQuestIdLimit(current)), undefined, true);
    },
    setConditionText(questId, conditionId, input) {
      const state = get();
      const { campaignId, locale } = state;
      const quest = currentQuests(state.config, campaignId).find(quest => quest.id === questId);
      const condition = quest?.conditions.find(entry => entry.id === conditionId);
      if (!condition) return;
      const value = input.trim() ? input : undefined;
      if (!value && !condition.textKey) return;
      const key = conditionTextKey(campaignId, questId, conditionId);
      const lang = cloneLang(state.lang);
      if (condition.textKey && condition.textKey !== key) {
        for (const locale of Object.keys(lang)) {
          const previous = state.lang[locale][condition.textKey];
          if (previous?.trim()) lang[locale][key] = previous;
          else delete lang[locale][key];
        }
      }
      const hasOther = Object.keys(lang).some(id => id !== locale && lang[id][key]?.trim());
      const { textKey: _, ...entry } = condition;
      const replacement = value || hasOther ? { ...entry, textKey: key } : entry;
      const config = mapQuests(state.config, campaignId, quest => quest.id === questId
        ? { ...quest, conditions: quest.conditions.map(condition => condition.id === conditionId ? replacement : condition) } : quest);
      state.setLang(locale, key, value, { config, lang });
    },
    setSkin(skinId) {
      set({ skinId });
      scheduleProject();
    },
    async setName(name, id = get().projectId ?? undefined) {
      name = name.trim();
      if (!id || !name) return;
      if (id !== get().projectId) {
        await waitForProjectSave(id);
        if (!await db.projects.update(id, { name, updatedAt: Date.now() })) throw Error(message(get().siteLocale, "ui.noProjectIsOpen"));
      }
      const current = get().projectId === id;
      set(state => ({
        ...(current ? { name } : {}),
        projects: state.projects.map(project => project.id === id ? { ...project, name, updatedAt: Date.now() } : project),
      }));
      if (current) scheduleProject();
    },
    setCampaignLockedProgress(lockedProgress) {
      const { config, campaignId, lang } = get();
      commit(mapCampaign(config, campaignId, campaign => ({ ...campaign, lockedProgress })), lang);
    },
    updateChapter(id, patch) {
      const { config, campaignId, lang } = get();
      const next = mapCampaign(config, campaignId, campaign => ({
        ...campaign, chapters: campaign.chapters.map(chapter => {
          if (chapter.id !== id) return chapter;
          const copy = { ...chapter, ...patch };
          if ("background" in patch) {
            copy.backgroundLayers = legacyLayers(patch.background);
            delete copy.background;
          }
          return copy;
        }),
      }));
      commit(next, lang);
      if ("background" in patch && !patch.background) void dropUnusedBackgrounds(next);
    },
    setBookBackground(background) {
      get().setLayers(legacyLayers(background), "book");
    },
    setLayers(backgroundLayers, scope = "page") {
      const { config, campaignId, chapterId, pageId, lang } = get();
      function replace<T extends { background?: unknown; backgroundLayers?: QuestConfig["backgroundLayers"] }>(owner: T) {
        const copy = { ...owner };
        delete copy.background;
        if (backgroundLayers === undefined) delete copy.backgroundLayers;
        else copy.backgroundLayers = backgroundLayers;
        return copy;
      }
      const next = scope === "book" ? replace(config)
        : scope === "chapter" ? mapCampaign(config, campaignId, campaign => ({
          ...campaign, chapters: campaign.chapters.map(chapter => chapter.id === chapterId ? replace(chapter) : chapter),
        }))
        : mapPages(config, campaignId, chapterId, page => page.id === pageId ? replace(page) : page);
      commit(next, lang);
      if (!backgroundLayers?.length) void dropUnusedBackgrounds(next);
    },
    setPageBackground(background) {
      get().setLayers(legacyLayers(background));
    },
    setBackgroundUnlocked(backgroundUnlocked) { set({ backgroundUnlocked }); },
    setSound(event, value) {
      const { config, lang } = get();
      commit({ ...config, sounds: { ...config.sounds, [event]: value } }, lang);
    },
    async importSound(file) {
      const { projectId, siteLocale } = get();
      if (!projectId) throw Error(message(siteLocale, "ui.noProjectIsOpen"));
      if (file.size > soundLimit) throw Error(message(siteLocale, "error.sound.tooLarge", {
        name: file.name, excess: file.size - soundLimit,
      }));
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { id, duration } = await inspectSound(bytes, file.name);
      const current = () => {
        const state = get();
        if (state.projectId !== projectId || state.corrupt) throw Error(message(siteLocale, "ui.noProjectIsOpen"));
        const sizes = new Map(Object.keys(state.config.soundAssets ?? {}).map(key => [key, state.soundFiles[key]?.length ?? 0]));
        sizes.set(id, bytes.length);
        checkSoundBudget(state.config, sizes, file.name, siteLocale);
        return state;
      };
      const before = current();
      if (before.config.soundAssets?.[id] && before.soundFiles[id]) return id;
      const logicalId = "sound:" + id;
      await db.blobs.put({ id: projectId + ":" + logicalId, projectId, logicalId, blob: new Blob([bytes], { type: "audio/ogg" }) });
      // File reads and decoding can overlap a project switch or another import.
      const { config, lang, soundFiles } = current();
      const metadata = config.soundAssets?.[id] ?? { name: file.name, duration };
      commit({ ...config, soundAssets: { ...config.soundAssets, [id]: metadata } }, lang,
        { soundFiles: { ...soundFiles, [id]: bytes } });
      return id;
    },
    removeSound(id) {
      const { config, lang, siteLocale } = get();
      if (!config.soundAssets || !Object.hasOwn(config.soundAssets, id)) return;
      if (soundReferences(config).some(({ ref }) => ref.source === "imported" && ref.id === id)) {
        throw Error(message(siteLocale, "sound.inUse"));
      }
      const soundAssets = { ...config.soundAssets };
      delete soundAssets[id];
      commit({ ...config, soundAssets }, lang);
    },
    async saveBackground(assetId, bytes, prospective) {
      const problem = backgroundFileError(bytes, get().siteLocale);
      if (problem) return problem;
      const { projectId, config, backgroundFiles } = get();
      if (!projectId) return message(get().siteLocale, "ui.noProjectIsOpen");
      const total = backgroundTotalBytes(prospective ?? config, backgroundFiles, assetId, bytes);
      const totalError = backgroundTotalError(total, get().siteLocale);
      if (totalError) return totalError;
      await db.blobs.put({
        id: `${projectId}:bg:${assetId}`, projectId, logicalId: `bg:${assetId}`,
        blob: new Blob([bytes], { type: "image/png" }),
      });
      if (get().projectId !== projectId) return message(get().siteLocale, "ui.noProjectIsOpen");
      const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
      const previous = get().backgroundUrls[assetId];
      if (previous) URL.revokeObjectURL(previous);
      let size: readonly [number, number] | undefined;
      try { size = pngSize(bytes); } catch { size = undefined; }
      set({
        backgroundFiles: { ...get().backgroundFiles, [assetId]: bytes },
        backgroundUrls: { ...get().backgroundUrls, [assetId]: url },
        backgroundSizes: size ? { ...get().backgroundSizes, [assetId]: size } : get().backgroundSizes,
      });
      return null;
    },
    setChapterIcon(chapterId, icon) {
      const state = get();
      const config = mapCampaign(state.config, state.campaignId, (campaign) => ({
        ...campaign,
        chapters: campaign.chapters.map((chapter) => chapter.id === chapterId ? { ...chapter, icon } : chapter),
      }));
      commit(config, state.lang);
    },
    setProgress(mode) {
      const state = get();
      const result = trySetProgressMode(modeOf(state), state.campaignId, mode);
      if (result.issue) return result.issue.message;
      commit(result.state.config, state.lang);
      return null;
    },
    unlockModes() {
      const state = get();
      const unlocked = unlockProject(modeOf(state));
      set({ progressModeLocked: unlocked.progressModeLocked });
      scheduleProject();
    },
    addChapter(branch = "main") {
      const state = get();
      const campaign = state.config.campaigns.find((entry) => entry.id === state.campaignId);
      if (!campaign) return;
      // A transferred chapter keeps its original translation keys.
      const id = uniqueId("chapter", new Set(campaign.chapters.map(chapter => chapter.id)),
        id => state.config.campaigns.some(c => c.chapters.some(ch => ch.titleKey === `tzgq.campaign.${campaign.id}.${id}`)));
      const pageId = uniqueId("page", new Set());
      const titleKey = `tzgq.campaign.${state.campaignId}.${id}`;
      const order = Math.max(...campaign.chapters.map((chapter) => chapter.order)) + 1;
      const config = mapCampaign(state.config, state.campaignId, (entry) => ({
        ...entry,
        chapters: [...entry.chapters, { id, titleKey, icon: "book", order, branch, pages: [{ id: pageId, titleKey: newPageTitleKey(state.config, state.campaignId, id, pageId), ...defaultPageSize(state.bookTarget) }] }],
      }));
      const lang = cloneLang(state.lang);
      for (const locale of defaultLocales(state.siteLocale)) (lang[locale] ??= {})[titleKey] = id;
      commit(config, lang, { chapterId: id, pageId, ...resetCamera });
    },
    setChapterBranch(chapterId, branch) {
      const state = get();
      const config = mapCampaign(state.config, state.campaignId, (campaign) => ({
        ...campaign,
        chapters: campaign.chapters.map((chapter) => chapter.id === chapterId ? { ...chapter, branch } : chapter),
      }));
      commit(config, state.lang);
    },
    addChapterGroup(title, chapterId) {
      const state = get();
      const campaign = state.config.campaigns.find((entry) => entry.id === state.campaignId);
      if (!campaign) return undefined;
      const id = uniqueId("group", new Set((campaign.chapterGroups ?? []).map(group => group.id)),
        id => state.config.campaigns.some(c => c.chapterGroups?.some(g => g.titleKey === `tzgq.campaign.${campaign.id}.group.${id}`)));
      const titleKey = `tzgq.campaign.${state.campaignId}.group.${id}`;
      const config = mapCampaign(state.config, state.campaignId, (entry) => ({
        ...entry,
        chapterGroups: [...(entry.chapterGroups ?? []), { id, titleKey }],
        chapters: entry.chapters.map((chapter) => chapter.id === chapterId ? { ...chapter, group: id } : chapter),
      }));
      const lang = cloneLang(state.lang);
      for (const locale of defaultLocales(state.siteLocale)) (lang[locale] ??= {})[titleKey] = defaultText("group", locale);
      (lang[state.locale] ??= {})[titleKey] = title;
      commit(config, lang);
      return id;
    },
    setChapterGroup(chapterId, group) {
      const state = get();
      const config = mapCampaign(state.config, state.campaignId, (campaign) => ({
        ...campaign,
        chapters: campaign.chapters.map((chapter) => {
          if (chapter.id !== chapterId) return chapter;
          const { group: _, ...rest } = chapter;
          return group ? { ...rest, group } : rest;
        }),
      }));
      commit(config, state.lang);
    },
    updateChapterGroup(groupId, patch) {
      const state = get();
      const config = mapCampaign(state.config, state.campaignId, (campaign) => ({
        ...campaign,
        chapterGroups: (campaign.chapterGroups ?? []).map((group) => {
          if (group.id !== groupId) return group;
          const { collapsed: _, ...rest } = group;
          return patch.collapsed ? { ...rest, collapsed: true } : rest;
        }),
      }));
      commit(config, state.lang);
    },
    moveChapterGroup(groupId, direction) {
      const state = get();
      const config = mapCampaign(state.config, state.campaignId, (campaign) => {
        const groups = [...(campaign.chapterGroups ?? [])];
        const index = groups.findIndex((group) => group.id === groupId);
        const swap = index + direction;
        if (index < 0 || swap < 0 || swap >= groups.length) return campaign;
        [groups[index], groups[swap]] = [groups[swap], groups[index]];
        return { ...campaign, chapterGroups: groups };
      });
      commit(config, state.lang);
    },
    deleteChapterGroup(groupId) {
      const state = get();
      const config = mapCampaign(state.config, state.campaignId, (campaign) => {
        const groups = (campaign.chapterGroups ?? []).filter((group) => group.id !== groupId);
        const { chapterGroups: _, ...rest } = campaign;
        return {
          ...rest,
          ...(groups.length ? { chapterGroups: groups } : {}),
          chapters: campaign.chapters.map((chapter) => {
            if (chapter.group !== groupId) return chapter;
            const { group: __, ...ungrouped } = chapter;
            return ungrouped;
          }),
        };
      });
      commit(config, removeUnusedText(state, config));
    },
    addPage() {
      const state = get();
      const chapter = currentChapter(state.config, state.campaignId, state.chapterId);
      if (!chapter) return;
      const pageId = uniqueId("page", new Set(chapter.pages.map((page) => page.id)));
      const next = mapCampaign(state.config, state.campaignId, (campaign) => ({
        ...campaign,
        chapters: campaign.chapters.map((entry) => entry.id === state.chapterId ? { ...entry, pages: [...entry.pages, { id: pageId, titleKey: newPageTitleKey(state.config, state.campaignId, state.chapterId, pageId), ...(state.skinId === "journal" ? clampJournalPage(defaultPageSize(state.bookTarget).width, defaultPageSize(state.bookTarget).height) : defaultPageSize(state.bookTarget)) }] } : entry),
      }));
      commit(next, state.lang, { pageId, ...resetCamera });
    },
    moveChapter(id, direction) {
      const state = get();
      const config = mapCampaign(state.config, state.campaignId, (campaign) => {
        const chapters = [...campaign.chapters].sort((a, b) => a.order - b.order);
        const index = chapters.findIndex((chapter) => chapter.id === id);
        const swap = index + direction;
        if (index < 0 || swap < 0 || swap >= chapters.length) return campaign;
        const order = chapters[index].order;
        chapters[index] = { ...chapters[index], order: chapters[swap].order };
        chapters[swap] = { ...chapters[swap], order };
        return { ...campaign, chapters };
      });
      commit(config, state.lang);
    },
    rename(kind, id, next, questId, automatic = false) {
      if (id === next || !isConfigId(next)) return;
      const state = get();
      if (kind === "page") {
        const chapter = currentChapter(state.config, state.campaignId, state.chapterId);
        if (!chapter || chapter.pages.some((page) => page.id === next)) return;
        const config = mapPages(state.config, state.campaignId, chapter.id, (page) => page.id === id ? { ...page, id: next } : page);
        const move = <T extends { chapterId: string; pageId: string }>(place: T): T => isAt(place, chapter.id, id) ? { ...place, pageId: next } : place;
        commit(mapQuests(config, state.campaignId, quest => quest.links ? { ...move(quest), links: quest.links.map(move) } : move(quest)),
          state.lang, { pageId: state.pageId === id ? next : state.pageId });
      }
      if (kind === "condition") {
        const quest = currentQuests(state.config, state.campaignId).find(entry => entry.id === questId);
        if (!quest || quest.conditions.some(entry => entry.id === next) || !quest.conditions.some(entry => entry.id === id)) return;
        const lang = cloneLang(state.lang);
        const conditions = quest.conditions.map(entry => entry.id === id ? {
          ...rekeyCondition(entry, state.campaignId, quest.id, quest.id, next, lang), id: next,
        } : entry);
        commit(mapQuests(state.config, state.campaignId, entry => entry.id === questId ? { ...entry, conditions } : entry), lang);
      }
      if (kind === "quest") {
        const draft = renamedQuest(state, id, next, automatic);
        if (draft) commit(draft.config, draft.lang, draft.extra, { campaignId: state.campaignId, from: id, to: next });
      }
    },
    setBookItem(value) {
      const { config, lang } = get();
      const next = { ...config };
      if (value) next.bookItem = value;
      else delete next.bookItem;
      commit(next, lang);
    },
    setGrantStarterBook(value) {
      set({ grantStarterBook: value });
      scheduleProject();
    },
    setAnimateIconSequences(value) {
      set({ animateIconSequences: value });
      scheduleProject();
    },
    noteIdentity(identity) {
      set({ identity });
      scheduleProject();
    },
    noteExported() {
      const state = get();
      const locked = lockAfterExport(modeOf(state));
      const frozen = new Set([...state.frozenQuestIds, ...questKeys(state.config)]);
      set({ progressModeLocked: true, lockedModes: locked.lockedModes, frozenQuestIds: [...frozen],
        automaticQuestIds: state.automaticQuestIds.filter(key => !frozen.has(key)) });
      scheduleProject();
    },
    async importMainPack(files, append = false) {
      const projectId = get().projectId;
      if (!projectId) throw new Error("ui.noProjectIsOpen");
      const folder = files[0]?.webkitRelativePath?.split("/")[0];
      const singleFolder = folder && files.every(file => file.webkitRelativePath.startsWith(folder + "/"));
      if (!files.length || (!append && files.length !== 1 && !singleFolder)) throw new Error("ui.selectOnlyOneMainPack");
      const archives = files.filter(file => /\.(mcaddon|mcpack|zip)$/i.test(file.name));
      const { catalog: imported, usedArchives, catalogs, references, structures, lootTables, recipes, interfaces } = await readPackImport(await Promise.all(archives.map(file => file.arrayBuffer())),
        files.filter(file => !archives.includes(file)));
      const names = singleFolder ? [folder] : archives.filter((_, i) => usedArchives.has(i)).map(file => file.name);
      const count = Object.keys(imported).length + [...structures.values()].reduce((sum, group) => sum + Object.keys(group).length, 0)
        || [...lootTables.values()].reduce((sum, group) => sum + Object.keys(group).length, 0)
        || [...recipes.values()].reduce((sum, lines) => sum + lines.length, 0)
        || [...interfaces.values()].reduce((sum, ui) => sum + ui.stations.length, 0);
      if (!count || !names.length) throw new Error("ui.noItemBlockOrEntityDefinitionsFoundImport");
      const current = get().packCatalog;
      if (append && !current.packs.length) throw new Error("ui.importTheMainPackFirst");
      const added = (singleFolder ? [{ name: folder, resources: imported, lootTables: Object.assign(Object.create(null), ...lootTables.values()), recipes: [...recipes.values()].flat(), pages: interfaces.size ? mergeUi([...interfaces.values()]) : undefined, structures: structures.get(0) ?? {}, references: [...references.values()].flat() }] : archives.flatMap((file, index) =>
        usedArchives.has(index) ? [{ name: file.name, lootTables: lootTables.get(index), recipes: recipes.get(index) ?? [], pages: interfaces.get(index), structures: structures.get(index) ?? {}, resources: catalogs.get(index) ?? {}, references: references.get(index) ?? [] }] : [])).map((pack, index) => ({
          ...pack, ui: !!pack.pages, id: crypto.randomUUID(), importedAt: Date.now(), kind: (!append && index === 0 ? "main" : "addon") as "main" | "addon",
        }));
      if (projectId !== get().projectId) return count;
      const packs = [...(append ? current.packs : []), ...added.map(({ pages: _pages, ...pack }) => pack)];
      const available = new Set(Object.keys(mergePackResources(packs)));
      const next = { packs, legacyAddons: append ? current.legacyAddons : [], removedIds: current.removedIds.filter(id => !available.has(id)) };
      await persistCatalog(projectId, next);
      // Only custom stations need these, so a full disk must not undo the import.
      await db.transaction("rw", db.packUi, async () => {
        const kept = new Set(packs.map(pack => pack.id));
        await db.packUi.where("projectId").equals(projectId).filter(row => !kept.has(row.id)).delete();
        await db.packUi.bulkPut(added.flatMap(({ id, pages }) => pages ? { id, projectId, data: new Blob([JSON.stringify(pages)], { type: "application/json" }) } : []));
      }).catch(() => undefined);
      if (projectId === get().projectId) {
        changePackCatalog(next);
      }
      return count;
    },
    async importBlobs(files) {
      const projectId = get().projectId;
      if (!projectId) return;
      if (files.some(file => file.logicalId.startsWith("sound:"))) throw Error(message(get().siteLocale, "sound.invalidAsset"));
      await db.blobs.bulkPut(files.map((file) => ({ id: `${projectId}:${file.logicalId}`, projectId, logicalId: file.logicalId, blob: file.blob })));
      const { iconUrls, uploadedIconIds } = await readIconUrls(projectId, get().skinOverrides, get().importedResources);
      if (get().projectId !== projectId) {
        replaceIconUrls(iconUrls, {});
        return;
      }
      const blobCount = Object.keys(iconUrls).length;
      set({
        blobCount,
        iconUrls: replaceIconUrls(get().iconUrls, iconUrls),
        uploadedIconIds,
        guide: shouldShowImportGuide({ dismissed: get().dismissedGuide, blobCount, publicAssets: get().publicAssets }),
      });
    },
    async backupProject(catalogOrId): Promise<string> {
      const id = typeof catalogOrId === "string" ? catalogOrId : get().projectId;
      if (!id) throw Error(message(get().siteLocale, "ui.noProjectIsOpen"));
      const { project, view, blobs } = await projectSource(id, typeof catalogOrId === "object" ? catalogOrId : undefined);
      return encodeBackup(project, view, blobs);
    },
    setIngameEditing(enabled) {
      const { config, lang } = get();
      const next = { ...config };
      if (enabled) next.ingameEditing = true;
      else delete next.ingameEditing;
      commit(next, lang);
    },
    editGuide(guide, lang) {
      const state = get();
      if (!state.config.guide) return;
      const config = { ...state.config, guide };
      commit(config, removeUnusedText({ ...state, lang: lang ?? state.lang }, config));
    },
    setEmbedBackup(enabled) {
      const { config, lang } = get();
      const next = { ...config };
      if (enabled) delete next.embedBackup;
      else next.embedBackup = false;
      commit(next, lang);
    },
    mergeGameEdits(edits) {
      const state = get();
      const { config, lang } = applyEdits(state.config, state.lang, edits, linkQuests);
      commit(config, removeUnusedText({ ...state, lang }, config));
    },
    async packBackup(identity, pictures): Promise<string> {
      const state = get();
      if (!state.projectId) throw Error(message(state.siteLocale, "ui.noProjectIsOpen"));
      const { project, blobs } = await projectSource(state.projectId,
        usedCatalog(state.config, state.packCatalog, state.importedResources, state.uploadedIconIds, pictures));
      const own = new Set(Object.values(state.skinOverrides));
      const config = JSON.stringify(state.config);
      const kept = await Promise.all(blobs.filter(({ logicalId }) => own.has(logicalId) || isUploadIconId(logicalId) ||
        /^(?:sound|bg):/.test(logicalId) || logicalId === MAIN_PACK_CATALOG || logicalId === ITEM_CATALOG)
        .map(async row => row.logicalId !== ITEM_CATALOG ? row : { ...row, blob: new Blob([JSON.stringify(Object.fromEntries(
          Object.entries(await readStoredItemNames(row.blob)).filter(([id]) => config.includes(JSON.stringify(id)))))], { type: "application/json" }) }));
      // As it is once exported. Where the author was looking is nobody else's business.
      return encodeBackup({ ...project, ...(identity ? { identity } : {}), progressModeLocked: true, lockedModes: lockAfterExport(modeOf(state)).lockedModes },
        { ...firstLocation(state.config), zoom: 1, panX: 0, panY: 0, preview: "derived", display: "graph", selection: null }, kept);
    },
    async restoreProject(text, fresh = false) {
      const restored = await decodeBackup(text, get().siteLocale, get().locale);
      const { view, blobs, ...project } = restored;
      if (fresh) Object.assign(project, { identity: null, progressModeLocked: false, lockedModes: {} });
      const id = crypto.randomUUID();
      await db.transaction("rw", db.projects, db.sessions, db.blobs, async () => {
        await db.projects.add({ ...rowFrom(id, project.name, project.config, project.lang), ...project, edgeWidth: project.edgeWidth ?? STROKE });
        if (view) await db.sessions.add({
          ...view, projectId: id, history: [{ config: project.config, lang: project.lang }], historyIndex: 0,
        });
        await db.blobs.bulkAdd(blobs.map(({ logicalId, blob }) => ({
          id: `${id}:${logicalId}`, projectId: id, logicalId, blob,
        })));
      });
      set((state) => ({ projects: [...state.projects, { id, name: project.name, updatedAt: Date.now() }] }));
      await get().selectProject(id);
    },
    async readUploads() {
      const { projectId, skinOverrides } = get();
      const uploads = new Map<string, Uint8Array>();
      if (!projectId) return uploads;
      const icons = await resolveIconBlobs(await readBlobs(projectId), skinOverrides);
      for (const [id, blob] of icons) uploads.set(id, new Uint8Array(await blob.arrayBuffer()));
      return uploads;
    },
    downloadCorrupt() {
      const blob = new Blob([get().corrupt ?? ""], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "tzgq-corrupt.json";
      link.click();
      URL.revokeObjectURL(url);
    },
  };
});

async function bootOnce() {
  try {
    await Promise.race([
      navigator.storage?.persist?.() ?? Promise.resolve(false),
      new Promise((resolve) => setTimeout(resolve, 400)),
    ]);
    await openEditor();
  } catch (error) {
    useEditor.setState({ ready: true, corrupt: error instanceof Error ? error.message : String(error) });
  }
}

// A project can still have a debounced write after switching to a different book.
async function waitForProjectSave(id: string): Promise<void> {
  if (useEditor.getState().saveStates[id] !== "saving") return;
  await new Promise<void>(resolve => {
    const stop = useEditor.subscribe(state => {
      if (state.saveStates[id] === "saving") return;
      stop();
      resolve();
    });
  });
}

async function projectSource(id: string, catalog?: PackCatalog) {
  const state = useEditor.getState();
  if (id === state.projectId) {
    const blobs = (await readBlobs(id)).filter(b => b.logicalId !== MAIN_PACK_CATALOG);
    const packs = catalog ?? state.packCatalog;
    if (packs.packs.length || packs.removedIds.length || packs.legacyAddons.length) blobs.push({
      id: `${id}:${MAIN_PACK_CATALOG}`, projectId: id, logicalId: MAIN_PACK_CATALOG,
      blob: new Blob([JSON.stringify(packs)], { type: "application/json" }),
    });
    return { project: { ...state, editorSchemaVersion: EDITOR_SCHEMA_VERSION }, view: viewFrom(state), blobs };
  }
  await waitForProjectSave(id);
  if (useEditor.getState().saveStates[id] === "failed") throw Error(message(state.siteLocale, "ui.saveFailed"));
  return db.transaction("r", db.projects, db.sessions, db.blobs, async () => {
    const row = await db.projects.get(id);
    if (!row) throw Error(message(state.siteLocale, "ui.noProjectIsOpen"));
    const loaded = loadOrKeep(row, null);
    if (!loaded.project) throw Error(loaded.error);
    const session = await db.sessions.get(id);
    // A damaged or empty undo history must not block copy or backup: fall back to the saved project.
    let current: HistoryEntry | undefined;
    try {
      const { history, historyIndex, missingCurrent } = readHistory(session, row.editorSchemaVersion);
      if (!missingCurrent) current = history[historyIndex];
    } catch { /* Same content the corrupt-project screen would offer to repair from. */ }
    const { config, lang } = current ?? loaded.project;
    const project = { ...row, ...loaded.project, config, lang };
    const view = session ? {
      campaignId: session.campaignId, chapterId: session.chapterId, pageId: session.pageId,
      zoom: session.zoom, panX: session.panX, panY: session.panY, preview: session.preview,
      display: session.display, locale: session.locale,
      selection: typeof session.selection === "string" ? { kind: "quest" as const, id: session.selection } : session.selection,
    } : { ...firstLocation(config), zoom: 1, panX: 0, panY: 0, preview: "derived", display: "graph" as const, selection: null };
    return { project, view, blobs: await readBlobs(id) };
  });
}

function readBlobs(projectId: string) {
  return db.blobs.where("projectId").equals(projectId).toArray();
}

async function readIconUrls(projectId: string, overrides: SkinOverrides, imported: ImportedResources) {
  const rows = await readBlobs(projectId);
  const uploads = await resolveIconBlobs(rows, {});
  const icons = Object.keys(overrides).length ? await resolveIconBlobs(rows, overrides) : uploads;
  const iconUrls = Object.fromEntries([...icons].map(([id, blob]) => [id, URL.createObjectURL(blob)]));
  for (const [key, resource] of Object.entries(imported)) {
    if (!resource.icon || uploads.has(key)) continue;
    if (iconUrls[key]) URL.revokeObjectURL(iconUrls[key]);
    iconUrls[key] = resource.icon.url;
  }
  return { iconUrls, uploadedIconIds: new Set(uploads.keys()) };
}

function replaceIconUrls(previous: Record<string, string>, next: Record<string, string>) {
  for (const url of Object.values(previous)) URL.revokeObjectURL(url);
  return next;
}

async function readMediaState(projectId: string) {
  const soundFiles: Record<string, Uint8Array> = {};
  const files: Record<string, Uint8Array> = {};
  const urls: Record<string, string> = {};
  const sizes: Record<string, readonly [number, number]> = {};
  for (const row of await readBlobs(projectId)) {
    if (/^sound:[0-9a-f]{64}$/.test(row.logicalId)) {
      soundFiles[row.logicalId.slice(6)] = new Uint8Array(await row.blob.arrayBuffer());
    }
    if (!row.logicalId.startsWith("bg:")) continue;
    const bytes = new Uint8Array(await row.blob.arrayBuffer());
    if (!isPng(bytes)) continue;
    const id = row.logicalId.slice("bg:".length);
    files[id] = bytes;
    urls[id] = URL.createObjectURL(row.blob);
    try { sizes[id] = pngSize(bytes); } catch { /* header-only read; skip a corrupt file */ }
  }
  return { soundFiles, backgroundFiles: files, backgroundUrls: urls, backgroundSizes: sizes };
}

function replaceBackgrounds(previous: Record<string, string>, next: Awaited<ReturnType<typeof readMediaState>>) {
  for (const url of Object.values(previous)) URL.revokeObjectURL(url);
  return next;
}

async function dropUnusedBackgrounds(config: QuestConfig) {
  const { projectId, backgroundFiles, backgroundUrls } = useEditor.getState();
  if (!projectId) return;
  const used = new Set(usedBackgroundIds(config));
  for (const entry of useEditor.getState().history) for (const id of usedBackgroundIds(entry.config)) used.add(id);
  const files = { ...backgroundFiles };
  const urls = { ...backgroundUrls };
  const sizes = { ...useEditor.getState().backgroundSizes };
  let changed = false;
  for (const id of Object.keys(files)) {
    if (used.has(id)) continue;
    await db.blobs.delete(`${projectId}:bg:${id}`);
    if (urls[id]) URL.revokeObjectURL(urls[id]);
    delete files[id];
    delete urls[id];
    delete sizes[id];
    changed = true;
  }
  if (changed && useEditor.getState().backgroundFiles === backgroundFiles) useEditor.setState({ backgroundFiles: files, backgroundUrls: urls, backgroundSizes: sizes });
}

async function openEditor() {
  const boot = useEditor.getState();
  let rows = await db.projects.toArray();
  const hadStoredProjects = rows.length > 0;
  if (!hadStoredProjects) {
    const id = crypto.randomUUID();
    const config = loadSampleConfig();
    config.sounds = { questComplete: { source: "vanilla", id: "random.orb" } };
    await db.projects.add({ ...rowFrom(id, defaultText("sample", boot.locale), config, sampleLang), bookTarget: FULL_TARGET });
    rows = await db.projects.toArray();
  }
  useEditor.setState({ projects: rows.map((row) => ({ id: row.id, name: row.name, updatedAt: row.updatedAt })), publicAssets: true });
  await boot.selectProject(rows.sort((a, b) => b.updatedAt - a.updatedAt)[0].id);
  useEditor.setState({ ready: true, hadStoredProjects });
}

function scheduleProject() {
  const state = useEditor.getState();
  if (!state.projectId || state.corrupt) return;
  const id = state.projectId;
  const revision = (projectRevisions.get(id) ?? 0) + 1;
  projectRevisions.set(id, revision);
  const mark = (value: "saving" | "saved" | "failed") => {
    if (projectRevisions.get(id) === revision) useEditor.setState(current => ({
      saveStates: { ...current.saveStates, [id]: value },
    }));
  };
  mark("saving");
  clearTimeout(projectTimers.get(id));
  projectTimers.set(id, setTimeout(() => {
    projectTimers.delete(id);
    const current = useEditor.getState();
    const save = pendingMigration.has(id)
      ? saveUpgrade(current.projectId === id && !current.corrupt ? current : state, id)
      : persistProject(state);
    void save.then(() => mark("saved"), () => mark("failed"));
  }, 300));
}

async function persistCatalog(projectId: string, catalog: PackCatalog) {
  if (savedCatalogs.get(projectId)?.deref() === catalog) return;
  const id = `${projectId}:${MAIN_PACK_CATALOG}`;
  const transaction = Dexie.currentTransaction;
  if (catalog.packs.length || catalog.removedIds.length || catalog.legacyAddons.length) {
    await db.blobs.put({ id, projectId, logicalId: MAIN_PACK_CATALOG,
      blob: new Blob([JSON.stringify(catalog)], { type: "application/json" }) });
  } else {
    await db.blobs.delete(id);
  }
  // A migration or translation batch can still roll back after the blob write.
  const remember = () => { savedCatalogs.set(projectId, new WeakRef(catalog)); };
  if (transaction) transaction.on("complete", remember);
  else remember();
}

async function persistProject(state: EditorState) {
  if (!state.projectId) return;
  await persistCatalog(state.projectId, state.packCatalog);
  await db.projects.update(state.projectId, {
    editorSchemaVersion: EDITOR_SCHEMA_VERSION,
    name: state.name,
    config: state.config,
    lang: state.lang,
    skinId: state.skinId,
    skinOverrides: state.skinOverrides,
    identity: state.identity,
    automaticQuestIds: state.automaticQuestIds,
    questNaming: state.questNaming,
    frozenQuestIds: state.frozenQuestIds,
    grantStarterBook: state.grantStarterBook,
    animateIconSequences: state.animateIconSequences,
    edgeWidth: state.edgeWidth,
    bookTarget: state.bookTarget,
    appearancePresets: state.appearancePresets,
    entityVisibility: state.entityVisibility,
    progressModeLocked: state.progressModeLocked,
    lockedModes: state.lockedModes,
    dismissedGuide: state.dismissedGuide,
    updatedAt: Date.now(),
  });
  const notify = () => projectUpdates?.postMessage(state.projectId);
  if (Dexie.currentTransaction) Dexie.currentTransaction.on("complete", notify);
  else notify();
}

export function viewFrom(state: EditorState) {
  return {
    campaignId: state.campaignId,
    chapterId: state.chapterId,
    pageId: state.pageId,
    zoom: state.zoom,
    panX: state.pan.x,
    panY: state.pan.y,
    preview: state.preview,
    display: state.display,
    selection: state.selection,
    locale: state.locale,
  };
}

async function saveUpgrade(state: EditorState, id: string) {
  await db.transaction("rw", db.projects, db.sessions, db.blobs, async () => {
    await persistProject(state);
    await writeSession(state);
  });
  pendingMigration.delete(id);
}

async function persistSession(state: EditorState) {
  if (!state.projectId || state.corrupt || pendingMigration.has(state.projectId)) return;
  await writeSession(state);
}

async function writeSession(state: EditorState) {
  if (!state.projectId) return;
  // Pack-only history steps deliberately stay in memory, never in IndexedDB or backups.
  const history = state.history.filter(entry => !packChanges.has(entry));
  const historyIndex = Math.max(0, state.history.slice(0, state.historyIndex + 1).filter(entry => !packChanges.has(entry)).length - 1);
  await db.sessions.put({
    ...viewFrom(state),
    projectId: state.projectId,
    history,
    historyIndex,
  });
}

function rowFrom(id: string, name: string, config: QuestConfig, lang: LangPack): ProjectRow {
  const now = Date.now();
  return {
    id, name, editorSchemaVersion: EDITOR_SCHEMA_VERSION, config, lang,
    skinId: "adrift", edgeWidth: 6, identity: null, progressModeLocked: false, lockedModes: {},
    dismissedGuide: false, createdAt: now, updatedAt: now,
  };
}

function modeOf(state: EditorState | ProjectRow) {
  return {
    config: state.config,
    progressModeLocked: state.progressModeLocked,
    lockedModes: state.lockedModes,
    identity: state.identity,
  };
}

function currentQuests(config: QuestConfig, campaignId: string) {
  return config.campaigns.find((campaign) => campaign.id === campaignId)?.quests ?? [];
}

function currentChapter(config: QuestConfig, campaignId: string, chapterId: string) {
  return config.campaigns.find((campaign) => campaign.id === campaignId)?.chapters.find((chapter) => chapter.id === chapterId);
}

function currentPage(config: QuestConfig, campaignId: string, chapterId: string, pageId: string) {
  return currentChapter(config, campaignId, chapterId)?.pages.find((page) => page.id === pageId);
}

// Expand only when a placement uses space beyond the original centered page.
function placementInBook(state: EditorState, page: { width: number; height: number }, node: { x: number; y: number; frameSize?: number }) {
  const { config, campaignId, chapterId, pageId } = state;
  if (inPageSafeArea(node, page)) return { config, x: node.x, y: node.y };
  if (state.bookTarget.kind === "full") {
    // Centred on every screen, so the page only grows as far as the new node needs.
    const half = frameSize(node) / 2 + 8;
    const x = Math.max(0, Math.ceil(half - node.x)), y = Math.max(0, Math.ceil(half - node.y));
    const width = Math.max(page.width, Math.ceil(node.x + half)) + x, height = Math.max(page.height, Math.ceil(node.y + half)) + y;
    if (width > Math.max(page.width, visibleCanvasGuide(state.bookTarget, state.skinId).width) || height > 4096) return;
    const grown = resizePageConfig(state, width, height, { x, y });
    return { x: node.x + x, y: node.y + y, config: grown };
  }
  const book = canvasViewport(projectBook(config.campaigns, state.bookTarget, state.skinId), state.skinId);
  if (page.height > book.height || (book.target.kind !== "desktop" && page.width > book.width)) return;
  const offset = pageInset(book, page);
  const x = node.x + offset.x, y = node.y + offset.y;
  if (!inPageSafeArea({ ...node, x, y }, book)) return;
  const expanded = mapPages(config, campaignId, chapterId, current => current.id === pageId ? {
    ...current, width: book.width, height: book.height,
    edges: current.edges?.map(edge => edge.waypoints ? {
      ...edge, waypoints: edge.waypoints.map(point => ({ x: point.x + offset.x, y: point.y + offset.y })),
    } : edge),
  } : current);
  return { x, y, config: translateNodes(expanded, state, offset.x, offset.y) };
}

function mapQuests(config: QuestConfig, campaignId: string, map: (quest: Quest) => Quest): QuestConfig {
  return {
    ...config,
    campaigns: config.campaigns.map((campaign) => !campaignId || campaign.id === campaignId ? { ...campaign, quests: campaign.quests.map(map) } : campaign),
  };
}

function mapCampaign(config: QuestConfig, campaignId: string, map: (campaign: QuestConfig["campaigns"][number]) => QuestConfig["campaigns"][number]): QuestConfig {
  return { ...config, campaigns: config.campaigns.map((campaign) => campaign.id === campaignId ? map(campaign) : campaign) };
}

function mapPages(config: QuestConfig, campaignId: string, chapterId: string, map: (page: QuestConfig["campaigns"][number]["chapters"][number]["pages"][number]) => QuestConfig["campaigns"][number]["chapters"][number]["pages"][number]): QuestConfig {
  return mapCampaign(config, campaignId, (campaign) => ({
    ...campaign,
    chapters: campaign.chapters.map((chapter) => chapter.id === chapterId ? { ...chapter, pages: chapter.pages.map(map) } : chapter),
  }));
}

function writeEdges(config: QuestConfig, campaignId: string, chapterId: string, pageId: string, edges: NonNullable<QuestConfig["campaigns"][number]["chapters"][number]["pages"][number]["edges"]>) {
  return mapPages(config, campaignId, chapterId, (page) => page.id === pageId ? { ...page, edges } : page);
}

function resizePageConfig(state: EditorState, width: number, height: number, shift: Point) {
  const { config, campaignId, chapterId, pageId } = state;
  const moved = Boolean(shift.x || shift.y);
  const translate = <T extends Point>(point: T): T => ({ ...point, x: point.x + shift.x, y: point.y + shift.y });
  const resized = mapPages(config, campaignId, chapterId, page => page.id !== pageId ? page : {
    ...page, width, height,
    ...(moved && page.edges ? { edges: page.edges.map(edge => edge.waypoints ? { ...edge, waypoints: edge.waypoints.map(translate) } : edge) } : {}),
  });
  return moved ? translateNodes(resized, state, shift.x, shift.y) : resized;
}

function currentQuestIdLimit(state: EditorState) {
  const campaign = state.config.campaigns.find(entry => entry.id === state.campaignId);
  return campaign ? questIdLimit(campaign) : 32;
}

function newQuestId(state: EditorState, used: Set<string>) {
  const limit = currentQuestIdLimit(state);
  const standard = uniqueId("quest", used);
  return standard.length <= limit ? standard : uniqueQuestSlug("q", used, limit);
}

function uniqueId(prefix: string, used: Set<string>, reserved = (_id: string) => false): string {
  let index = 1;
  while (used.has(`${prefix}_${index}`) || reserved(`${prefix}_${index}`)) index++;
  return `${prefix}_${index}`;
}

async function localizedTargetName(locale: SiteLocale, target: { kind: string; id: string }) {
  const local = pickerName(target.kind + "/" + target.id.slice("minecraft:".length), locale);
  if (local) return local;
  const shards = await loadNameShards(locale);
  // Do not materialize a fallback translation in the project.
  return shards[locale]?.names[target.kind + "/" + target.id];
}

/** The languages that get a text of their own when something new needs a name. */
export const projectLocales = (site: SiteLocale, locale: SiteLocale) => [...new Set([...defaultLocales(site), locale])];

function defaultLocales(locale: SiteLocale) {
  return [...new Set<SiteLocale>([...baseLocales, locale])];
}

// Only prune keys whose final reference was removed, preserving unrelated imported strings.
function mergeText(lang: LangPack, strings?: LangPack): LangPack {
  if (!strings) return lang;
  const merged = { ...lang };
  for (const [locale, values] of Object.entries(strings)) merged[locale] = { ...lang[locale], ...values };
  return merged;
}

function removeUnusedText(state: EditorState, config: QuestConfig): LangPack {
  const remaining = new Set(projectKeys(config, state.lang));
  const removed = projectKeys(state.config, state.lang).filter(key => !remaining.has(key));
  if (!removed.length) return state.lang;
  const lang = cloneLang(state.lang);
  for (const bucket of Object.values(lang)) for (const key of removed) delete bucket[key];
  return lang;
}

export function currentEdges(state: Pick<EditorState, "config" | "campaignId" | "chapterId" | "pageId">) {
  return pageEdges(state.config, state.campaignId, state.chapterId, state.pageId);
}

function pageQuests(state: Pick<EditorState, "config" | "campaignId" | "chapterId" | "pageId">) {
  return pageNodes(state.config.campaigns.find(campaign => campaign.id === state.campaignId), state.chapterId, state.pageId);
}

/** Places the nodes of one page. Linked quests move their link, not the quest. */
function placeNodes(config: QuestConfig, place: Pick<EditorState, "campaignId" | "chapterId" | "pageId">, patch: (node: PageNode) => Parameters<typeof placeNode>[3] | undefined) {
  return mapQuests(config, place.campaignId, quest => {
    const node = nodeAt(quest, place.chapterId, place.pageId);
    const change = node && patch(node);
    return change ? placeNode(quest, place.chapterId, place.pageId, change) : quest;
  });
}
const translateNodes = (config: QuestConfig, place: Pick<EditorState, "campaignId" | "chapterId" | "pageId">, dx: number, dy: number) =>
  placeNodes(config, place, ({ x, y }) => ({ x: x + dx, y: y + dy }));

export function selectedIds(selection: Selection): string[] {
  if (selection?.kind === "quest") return [selection.id];
  return selection?.kind === "quests" ? selection.ids : [];
}

function appendNodes(state: EditorState, nodes: Quest[], edges: Edge[]) {
  const config = mapCampaign(state.config, state.campaignId, (campaign) => ({ ...campaign, quests: [...campaign.quests, ...nodes] }));
  return edges.length ? writeEdges(config, state.campaignId, state.chapterId, state.pageId, [...currentEdges(state), ...edges]) : config;
}

function rekeyCondition(entry: Quest["conditions"][number], campaign: string, fromQuest: string, toQuest: string, toCondition: string, lang: LangPack) {
  const old = conditionTextKey(campaign, fromQuest, entry.id);
  if (entry.textKey !== old) return entry;
  const textKey = conditionTextKey(campaign, toQuest, toCondition);
  for (const locale of Object.keys(lang)) {
    if (Object.hasOwn(lang[locale], old)) {
      lang[locale][textKey] = lang[locale][old];
      delete lang[locale][old];
    }
  }
  return { ...entry, textKey };
}

function updateDependency(state: Pick<EditorState, "config" | "campaignId">, fromId: string, toId: string, add: boolean, display = add) {
  const { config, campaignId } = state;
  const quests = currentQuests(config, campaignId);
  const from = quests.find(quest => quest.id === fromId);
  const to = quests.find(quest => quest.id === toId);
  if (!to || (add && (!from || fromId === toId))) return config;

  const change = (ids: string[], checked: boolean) => ids.includes(fromId) === checked ? ids :
    checked ? [...ids, fromId] : ids.filter(id => id !== fromId);
  const deps = change(to.deps, add);
  const previous = revealIds(to);
  const shown = change(previous, display);
  const updated = withGroups(to, deps, shown);
  if ((updated.reveal?.quests.length ?? 0) > REVEAL_LIMIT) return config;
  const next = deps === to.deps && shown === previous ? config :
    mapQuests(config, campaignId, quest => quest.id === toId ? updated : quest);
  if (deps === to.deps && display !== add) return next;
  if (add && next !== config) {
    const campaign = next.campaigns.find(entry => entry.id === campaignId)!;
    if (deadlockPath(campaign, toId)) return config;
  }
  // Every page that shows both quests draws the line: their own page, and pages with links.
  const matches = (edge: Edge) => edge.from === fromId && edge.to === toId;
  const lines = (edges: Edge[]) => {
    if (edges.some(edge => matches(edge) && edge.decorative)) {
      if (!add) return edges;
      return edges.map(edge => {
        if (!matches(edge)) return edge;
        const copy = { ...edge };
        delete copy.decorative;
        return copy;
      });
    }
    if (edges.some(matches) === add) return edges;
    return add ? [...edges, { from: fromId, to: toId }] : edges.filter(edge => !matches(edge));
  };
  if (!from) return next;
  let result = next;
  for (const { chapterId, pageId } of [to, ...to.links ?? []]) {
    const page = nodeAt(from, chapterId, pageId) && currentPage(result, campaignId, chapterId, pageId);
    if (!page?.edges) continue;
    const edges = lines(page.edges);
    if (edges !== page.edges) result = writeEdges(result, campaignId, chapterId, pageId, edges);
  }
  return result;
}

export const linkQuests: LinkQuests = (config, campaignId, from, to, add) => updateDependency({ config, campaignId }, from, to, add);

function followNewQuests(state: EditorState, ids: string[]) {
  return [...new Set([
    ...state.automaticQuestIds, ...ids.map(id => `${state.campaignId}/${id}`),
  ])];
}

function questKeys(config: QuestConfig) {
  return config.campaigns.flatMap(campaign => campaign.quests.map(quest => `${campaign.id}/${quest.id}`));
}

function followsQuestTitle(state: EditorState, key: string) {
  return state.automaticQuestIds.includes(key) && !state.frozenQuestIds.includes(key);
}

function reservedQuestIds(state: EditorState) {
  const prefix = `${state.campaignId}/`;
  return new Set([
    ...currentQuests(state.config, state.campaignId).map(quest => quest.id),
    ...state.frozenQuestIds.filter(id => id.startsWith(prefix)).map(id => id.slice(prefix.length)),
  ]);
}

function restoreNaming(state: EditorState, rename: HistoryEntry["questRename"], undo: boolean): Partial<EditorState> {
  if (!rename) return {};
  const from = undo ? rename.to : rename.from;
  const to = undo ? rename.from : rename.to;
  const previous = `${rename.campaignId}/${from}`;
  const next = `${rename.campaignId}/${to}`;
  const questNaming = { ...state.questNaming };
  if (questNaming[previous]) {
    questNaming[next] = questNaming[previous];
    delete questNaming[previous];
  }
  const automaticQuestIds = state.automaticQuestIds.map(key => key === previous ? next : key);
  const frozenQuestIds = state.frozenQuestIds.includes(previous)
    ? [...new Set([...state.frozenQuestIds, next])] : state.frozenQuestIds;
  return { questNaming, automaticQuestIds, frozenQuestIds,
    ...(state.campaignId === rename.campaignId && state.selection?.kind === "quest" && state.selection.id === from
      ? { selection: { kind: "quest", id: to } } : {}) };
}

function renamedQuest(state: EditorState, id: string, next: string, automatic: boolean) {
  if (reservedQuestIds(state).has(next)) return;
  const lang = cloneLang(state.lang);
  const oldPrefix = `tzgq.campaign.${state.campaignId}.${id}`;
  const newPrefix = `tzgq.campaign.${state.campaignId}.${next}`;
  const quest = currentQuests(state.config, state.campaignId).find(entry => entry.id === id);
  if (!quest) return;
  const titleKey = quest.titleKey === oldPrefix ? moveLangKey(lang, quest.titleKey, newPrefix) : quest.titleKey;
  const descriptionKey = quest.descriptionKey === `${oldPrefix}_desc`
    ? moveLangKey(lang, quest.descriptionKey, `${newPrefix}_desc`) : quest.descriptionKey;
  const toast = quest.toast && Object.fromEntries((["headingKey", "nameKey"] as const).flatMap(field => {
    const key = quest.toast![field];
    return key ? [[field, key === oldPrefix + toastSuffix[field] ? moveLangKey(lang, key, newPrefix + toastSuffix[field]) : key]] : [];
  }));
  const descriptions = new Set(currentQuests(state.config, state.campaignId).map(entry => entry.id === id ? descriptionKey : entry.descriptionKey));
  for (const strings of Object.values(lang)) for (const key of descriptions) {
    if (strings?.[key]) strings[key] = remapLinks(strings[key], target => target === id ? next : undefined);
  }
  const config = mapCampaign(state.config, state.campaignId, (campaign) => ({
    ...campaign,
    quests: campaign.quests.map((quest) => ({
      ...remapGroups(quest, dep => dep === id ? next : dep),
      ...(quest.id === id ? { id: next, titleKey, descriptionKey, ...(toast ? { toast } : {}), conditions: quest.conditions.map(entry =>
        rekeyCondition(entry, state.campaignId, id, next, entry.id, lang)) } : {}),
    })),
    chapters: campaign.chapters.map((chapter) => ({
      ...chapter,
      ...(chapter.requires && "quests" in chapter.requires ? {
        requires: { ...chapter.requires, quests: chapter.requires.quests.map(dep => dep === id ? next : dep) },
      } : {}),
      pages: chapter.pages.map((page) => page.edges ? { ...page, edges: page.edges.map((edge) => ({ ...edge, from: edge.from === id ? next : edge.from, to: edge.to === id ? next : edge.to })) } : page),
    })),
  }));
  if (config.bounties && !config.campaigns.some(campaign => campaign.quests.some(entry => entry.id === id))) {
    config.bounties = config.bounties.map(({ unlock, ...bounty }) => ({
      ...bounty,
      unlock: unlock && "questId" in unlock && unlock.questId === id ? { questId: next } : unlock,
      pools: bounty.pools.map(pool => ({
        ...pool, ...(pool.requires?.questId === id ? { requires: { ...pool.requires, questId: next } } : {}),
        bounties: pool.bounties.map(entry => entry.requires?.questId === id ? { ...entry, requires: { questId: next } } : entry),
      })),
    }));
  }
  const selected = state.selection?.kind === "quest" && state.selection.id === id;
  const tracked = `${state.campaignId}/${id}`;
  const automaticQuestIds = state.automaticQuestIds.flatMap(key => key !== tracked ? [key] :
    automatic ? [`${state.campaignId}/${next}`] : []);
  const questNaming = { ...state.questNaming };
  if (questNaming[tracked]) {
    questNaming[`${state.campaignId}/${next}`] = questNaming[tracked];
    delete questNaming[tracked];
  }
  return { config, lang, extra: {
    automaticQuestIds, questNaming, ...(selected ? { selection: { kind: "quest", id: next } as Selection } : {}),
  } };
}

/** Whose toast a text belongs to: a quest, or one of the two of a bounty. */
export type ToastOwner = "quest" | "toast" | "failToast";

/** Where the texts of a quest's toast live, after the key of its title. */
const toastSuffix = { headingKey: "_toast_heading", nameKey: "_toast_name" } as const;

function moveLangKey(lang: LangPack, from: string, to: string) {
  for (const locale of Object.keys(lang)) {
    if (!Object.hasOwn(lang[locale], from)) continue;
    lang[locale][to] = lang[locale][from];
    delete lang[locale][from];
  }
  return to;
}

bindSiteLocale(() => useEditor.getState().siteLocale);
