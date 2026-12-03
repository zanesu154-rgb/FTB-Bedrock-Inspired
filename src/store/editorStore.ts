import { create } from "zustand";
import { edgePolyline, boxesOverlap } from "../editor/geometry";
import type { PreviewMode } from "../editor/preview";
import type { LangPack } from "../schema/lang";
import { EDITOR_SCHEMA_VERSION } from "../schema/limits";
import { loadOrKeep } from "../schema/migrate";
import { pageEdges } from "../schema/edges";
import { loadSampleConfig, sampleLang } from "../schema/sample";
import type { Quest, QuestConfig } from "../schema/quest";
import { db, type ProjectRow } from "./db";
import { decodeBackup, encodeBackup } from "./backup";
import { resolveIconBlobs, type SkinOverrides } from "../skin/uploads";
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

type HistoryEntry = { config: QuestConfig; lang: LangPack };
export type Selection = { kind: "quest"; id: string } | { kind: "edge"; index: number } | null;

type EditorState = {
  ready: boolean;
  guide: boolean;
  corrupt: string | null;
  projects: { id: string; name: string }[];
  projectId: string | null;
  name: string;
  config: QuestConfig;
  lang: LangPack;
  skinId: SkinId;
  skinOverrides: SkinOverrides;
  identity: ExportIdentity | null;
  progressModeLocked: boolean;
  lockedModes: Record<string, ProgressMode>;
  dismissedGuide: boolean;
  campaignId: string;
  chapterId: string;
  pageId: string;
  selection: Selection;
  zoom: number;
  pan: { x: number; y: number };
  preview: PreviewMode;
  display: "graph" | "list";
  history: HistoryEntry[];
  historyIndex: number;
  publicAssets: boolean;
  blobCount: number;
  iconUrls: Record<string, string>;
  boot: () => Promise<void>;
  dismissGuide: () => void;
  selectProject: (id: string) => Promise<void>;
  createProject: () => Promise<void>;
  duplicate: () => Promise<void>;
  removeProject: () => Promise<void>;
  undo: () => void;
  redo: () => void;
  setPreview: (preview: PreviewMode) => void;
  setDisplay: (display: "graph" | "list") => void;
  setZoom: (zoom: number, pan: { x: number; y: number }) => void;
  resetView: () => void;
  select: (selection: Selection) => void;
  openPage: (campaignId: string, chapterId: string, pageId: string) => void;
  moveQuest: (id: string, x: number, y: number) => boolean;
  nudge: (dx: number, dy: number) => void;
  addQuest: (x: number, y: number) => void;
  addDep: (fromId: string, toId: string) => void;
  setWaypoint: (edgeIndex: number, waypointIndex: number, x: number, y: number) => void;
  updateQuest: (id: string, patch: Partial<Quest>) => void;
  deleteSelection: () => void;
  setLang: (locale: "en_US" | "zh_CN", key: string, value: string) => void;
  setSkin: (skinId: "prototype" | "adrift") => void;
  setName: (name: string) => void;
  setChapterIcon: (chapterId: string, icon: string) => void;
  setProgress: (mode: ProgressMode) => string | null;
  unlockModes: () => void;
  addChapter: (branch?: "main" | "side") => void;
  setChapterBranch: (chapterId: string, branch: "main" | "side") => void;
  addPage: () => void;
  moveChapter: (id: string, direction: -1 | 1) => void;
  rename: (kind: "chapter" | "page" | "quest", id: string, next: string) => void;
  noteIdentity: (identity: ExportIdentity) => void;
  noteExported: () => void;
  importBlobs: (files: { logicalId: string; blob: Blob }[]) => Promise<void>;
  backupProject: () => Promise<string>;
  restoreProject: (text: string) => Promise<void>;
  readUploads: () => Promise<Map<string, Uint8Array>>;
  downloadCorrupt: () => void;
};

const projectTimers = new Map<string, ReturnType<typeof setTimeout>>();
let booting: Promise<void> | null = null;

function snapshot(config: QuestConfig, lang: LangPack): string {
  return JSON.stringify({ config, lang });
}

function pushHistory(history: HistoryEntry[], index: number, config: QuestConfig, lang: LangPack) {
  if (history[index] && snapshot(history[index].config, history[index].lang) === snapshot(config, lang)) {
    return { history, historyIndex: index };
  }
  const next = history.slice(0, index + 1);
  next.push({ config, lang });
  while (next.length > 50) next.shift();
  return { history: next, historyIndex: next.length - 1 };
}

function firstLocation(config: QuestConfig) {
  const campaign = config.campaigns[0];
  const chapter = [...campaign.chapters].sort((a, b) => a.order - b.order)[0];
  return { campaignId: campaign.id, chapterId: chapter.id, pageId: chapter.pages[0].id };
}

export const useEditor = create<EditorState>((set, get) => {
  const commit = (config: QuestConfig, lang: LangPack, extra: Partial<EditorState> = {}) => {
    const history = pushHistory(get().history, get().historyIndex, config, lang);
    set({ config, lang, ...history, ...extra });
    void persistSession(get());
    scheduleProject();
  };

  return {
    ready: false,
    guide: false,
    corrupt: null,
    projects: [],
    projectId: null,
    name: "远征",
    config: loadSampleConfig(),
    lang: sampleLang,
    skinId: "prototype",
    skinOverrides: {},
    identity: null,
    progressModeLocked: false,
    lockedModes: {},
    dismissedGuide: false,
    ...firstLocation(loadSampleConfig()),
    selection: null,
    zoom: 1,
    pan: { x: 0, y: 0 },
    preview: "derived",
    display: "graph",
    history: [{ config: loadSampleConfig(), lang: sampleLang }],
    historyIndex: 0,
    publicAssets: false,
    blobCount: 0,
    iconUrls: {},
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
        set({ corrupt: loaded.corrupt ?? JSON.stringify(row), projectId: id, name: row.name });
        return;
      }
      const session = await db.sessions.get(id);
      const iconUrls = await readIconUrls(id, row.skinOverrides ?? {});
      const blobCount = Object.keys(iconUrls).length;
      const config = session?.history?.[session.historyIndex]?.config ?? loaded.project.config;
      const lang = session?.history?.[session.historyIndex]?.lang ?? loaded.project.lang;
      const loc = firstLocation(config);
      set({
        corrupt: null,
        projectId: id,
        name: row.name,
        config,
        lang,
        skinId: row.skinId,
        skinOverrides: row.skinOverrides ?? {},
        identity: row.identity,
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
        selection: typeof session?.selection === "string" ? { kind: "quest", id: session.selection } : session?.selection ?? null,
        history: session?.history?.length ? session.history : [{ config, lang }],
        historyIndex: session?.history?.length ? session.historyIndex : 0,
        blobCount,
        iconUrls: replaceIconUrls(get().iconUrls, iconUrls),
        guide: shouldShowImportGuide({ dismissed: row.dismissedGuide, blobCount, publicAssets: get().publicAssets }),
      });
    },
    async createProject() {
      const id = crypto.randomUUID();
      const config = loadSampleConfig();
      await db.projects.add(rowFrom(id, "未命名项目", config, sampleLang));
      set({ projects: [...get().projects, { id, name: "未命名项目" }] });
      await get().selectProject(id);
    },
    async duplicate() {
      const current = get();
      const sourceId = current.projectId;
      if (!sourceId) return;
      const id = crypto.randomUUID();
      const copied = duplicateProject(modeOf(current));
      const name = `${current.name} 副本`;
      await db.transaction("rw", db.projects, db.blobs, async () => {
        const blobs = await readBlobs(sourceId);
        await db.projects.add({
          ...rowFrom(id, name, copied.config, current.lang),
          identity: copied.identity,
          progressModeLocked: copied.progressModeLocked,
          lockedModes: copied.lockedModes,
          skinId: current.skinId,
          skinOverrides: current.skinOverrides,
        });
        await db.blobs.bulkAdd(blobs.map(({ logicalId, blob }) => ({
          id: `${id}:${logicalId}`, projectId: id, logicalId, blob,
        })));
      });
      set((state) => ({ projects: [...state.projects, { id, name }] }));
      await get().selectProject(id);
    },
    async removeProject() {
      const id = get().projectId;
      if (!id) return;
      await db.projects.delete(id);
      await db.sessions.delete(id);
      await db.blobs.where("projectId").equals(id).delete();
      const projects = get().projects.filter((project) => project.id !== id);
      set({ projects });
      if (projects.length) await get().selectProject(projects[0].id);
      else await get().createProject();
    },
    undo() {
      const { history, historyIndex } = get();
      if (historyIndex <= 0) return;
      const index = historyIndex - 1;
      set({ historyIndex: index, config: history[index].config, lang: history[index].lang });
      void persistSession(get());
      scheduleProject();
    },
    redo() {
      const { history, historyIndex } = get();
      if (historyIndex >= history.length - 1) return;
      const index = historyIndex + 1;
      set({ historyIndex: index, config: history[index].config, lang: history[index].lang });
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
      set({ zoom: 1, pan: { x: 0, y: 0 } });
      void persistSession(get());
    },
    select(selection) {
      set({ selection });
    },
    openPage(campaignId, chapterId, pageId) {
      set({ campaignId, chapterId, pageId, selection: null });
      void persistSession(get());
    },
    moveQuest(id, x, y) {
      const { config, campaignId, chapterId, pageId } = get();
      const quests = currentQuests(config, campaignId).filter((quest) => quest.pageId === pageId && quest.chapterId === chapterId);
      const page = currentPage(config, campaignId, chapterId, pageId);
      if (!page) return false;
      const nx = Math.round(x);
      const ny = Math.round(y);
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) return false;
      if (quests.some((quest) => quest.id !== id && boxesOverlap(quest, { x: nx, y: ny }))) return false;
      commit(patchQuest(config, id, { x: nx, y: ny }), get().lang);
      return true;
    },
    nudge(dx, dy) {
      const selection = get().selection;
      if (selection?.kind !== "quest") return;
      const quest = findQuest(get().config, selection.id);
      if (!quest) return;
      get().moveQuest(quest.id, quest.x + dx, quest.y + dy);
    },
    addQuest(x, y) {
      const state = get();
      const page = currentPage(state.config, state.campaignId, state.chapterId, state.pageId);
      if (!page) return;
      const id = uniqueId("quest", new Set(currentQuests(state.config, state.campaignId).map((quest) => quest.id)));
      const titleKey = `tzgq.campaign.${state.campaignId}.${id}`;
      const descriptionKey = `${titleKey}_desc`;
      const quest: Quest = {
        id, chapterId: state.chapterId, pageId: state.pageId,
        x: Math.round(x),
        y: Math.round(y),
        titleKey, descriptionKey, icon: "book", shape: "circle", deps: [], depMode: "all",
        conditions: [{ id: "confirm", type: "checkmark" }], rewards: [],
      };
      const config = {
        ...state.config,
        campaigns: state.config.campaigns.map((campaign) => campaign.id === state.campaignId ? { ...campaign, quests: [...campaign.quests, quest] } : campaign),
      };
      const lang = {
        en_US: { ...state.lang.en_US, [titleKey]: id, [descriptionKey]: "Complete the task conditions." },
        zh_CN: { ...state.lang.zh_CN, [titleKey]: id, [descriptionKey]: "完成任务条件。" },
      };
      commit(config, lang, { selection: { kind: "quest", id } });
    },
    addDep(fromId, toId) {
      if (fromId === toId) return;
      const state = get();
      const config = mapQuests(state.config, state.campaignId, (quest) => {
        if (quest.id !== toId || quest.deps.includes(fromId)) return quest;
        return { ...quest, deps: [...quest.deps, fromId] };
      });
      const from = findQuest(config, fromId);
      const to = findQuest(config, toId);
      let next = config;
      if (from && to && from.pageId === to.pageId && from.chapterId === to.chapterId) {
        next = mapPages(config, state.campaignId, to.chapterId, (page) => {
          if (page.id !== to.pageId || !page.edges) return page;
          if (page.edges.some((edge) => edge.from === fromId && edge.to === toId)) return page;
          return { ...page, edges: [...page.edges, { from: fromId, to: toId }] };
        });
      }
      commit(next, state.lang);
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
        return { ...edge, waypoints };
      });
      commit(writeEdges(state.config, state.campaignId, state.chapterId, state.pageId, edges), state.lang, { selection: { kind: "edge", index: edgeIndex } });
    },
    updateQuest(id, patch) {
      const state = get();
      commit(patchQuest(state.config, id, patch), state.lang);
    },
    deleteSelection() {
      const state = get();
      const selection = state.selection;
      if (!selection) return;
      if (selection.kind === "edge") {
        const config = mapPages(state.config, state.campaignId, state.chapterId, (page) => {
          if (page.id !== state.pageId) return page;
          const edges = page.edges ?? pageEdges(state.config, state.campaignId, state.chapterId, page.id);
          return { ...page, edges: edges.filter((_, index) => index !== selection.index) };
        });
        commit(config, state.lang, { selection: null });
        return;
      }
      const config = mapCampaign(state.config, state.campaignId, (campaign) => ({
        ...campaign,
        quests: campaign.quests
          .filter((quest) => quest.id !== selection.id)
          .map((quest) => ({ ...quest, deps: quest.deps.filter((dep) => dep !== selection.id) })),
        chapters: campaign.chapters.map((chapter) => ({
          ...chapter,
          pages: chapter.pages.map((page) => page.edges ? { ...page, edges: page.edges.filter((edge) => edge.from !== selection.id && edge.to !== selection.id) } : page),
        })),
      }));
      commit(config, state.lang, { selection: null });
    },
    setLang(locale, key, value) {
      const state = get();
      commit(state.config, { ...state.lang, [locale]: { ...state.lang[locale], [key]: value } });
    },
    setSkin(skinId) {
      set({ skinId });
      scheduleProject();
    },
    setName(name) {
      const projectId = get().projectId;
      set({
        name,
        projects: get().projects.map((project) => project.id === projectId ? { ...project, name } : project),
      });
      scheduleProject();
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
      const id = uniqueId("chapter", new Set(campaign.chapters.map((chapter) => chapter.id)));
      const pageId = uniqueId("page", new Set());
      const titleKey = `tzgq.campaign.${state.campaignId}.${id}`;
      const order = Math.max(...campaign.chapters.map((chapter) => chapter.order)) + 1;
      const config = mapCampaign(state.config, state.campaignId, (entry) => ({
        ...entry,
        chapters: [...entry.chapters, { id, titleKey, icon: "book", order, branch, pages: [{ id: pageId, width: 158, height: 120 }] }],
      }));
      const lang = addKeys(state.lang, titleKey, id);
      commit(config, lang, { chapterId: id, pageId });
    },
    setChapterBranch(chapterId, branch) {
      const state = get();
      const config = mapCampaign(state.config, state.campaignId, (campaign) => ({
        ...campaign,
        chapters: campaign.chapters.map((chapter) => chapter.id === chapterId ? { ...chapter, branch } : chapter),
      }));
      commit(config, state.lang);
    },
    addPage() {
      const state = get();
      const chapter = currentChapter(state.config, state.campaignId, state.chapterId);
      if (!chapter) return;
      const pageId = uniqueId("page", new Set(chapter.pages.map((page) => page.id)));
      const config = mapPages(state.config, state.campaignId, state.chapterId, (page) => page);
      const next = mapCampaign(config, state.campaignId, (campaign) => ({
        ...campaign,
        chapters: campaign.chapters.map((entry) => entry.id === state.chapterId ? { ...entry, pages: [...entry.pages, { id: pageId, width: 158, height: 120 }] } : entry),
      }));
      commit(next, state.lang, { pageId });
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
    rename(kind, id, next) {
      if (!/^[a-z0-9_]+$/.test(next)) return;
      const state = get();
      if (kind === "quest") {
        const config = mapCampaign(state.config, state.campaignId, (campaign) => ({
          ...campaign,
          quests: campaign.quests.map((quest) => ({
            ...quest,
            id: quest.id === id ? next : quest.id,
            deps: quest.deps.map((dep) => dep === id ? next : dep),
          })),
          chapters: campaign.chapters.map((chapter) => ({
            ...chapter,
            pages: chapter.pages.map((page) => page.edges ? { ...page, edges: page.edges.map((edge) => ({ ...edge, from: edge.from === id ? next : edge.from, to: edge.to === id ? next : edge.to })) } : page),
          })),
        }));
        commit(config, state.lang, { selection: { kind: "quest", id: next } });
      }
    },
    noteIdentity(identity) {
      set({ identity });
      scheduleProject();
    },
    noteExported() {
      const locked = lockAfterExport(modeOf(get()));
      set({ progressModeLocked: true, lockedModes: locked.lockedModes, identity: get().identity });
      scheduleProject();
    },
    async importBlobs(files) {
      const projectId = get().projectId;
      if (!projectId) return;
      await db.blobs.bulkPut(files.map((file) => ({ id: `${projectId}:${file.logicalId}`, projectId, logicalId: file.logicalId, blob: file.blob })));
      const iconUrls = await readIconUrls(projectId, get().skinOverrides);
      if (get().projectId !== projectId) {
        replaceIconUrls(iconUrls, {});
        return;
      }
      const blobCount = Object.keys(iconUrls).length;
      set({
        blobCount,
        iconUrls: replaceIconUrls(get().iconUrls, iconUrls),
        guide: shouldShowImportGuide({ dismissed: get().dismissedGuide, blobCount, publicAssets: get().publicAssets }),
      });
    },
    async backupProject() {
      const state = get();
      if (!state.projectId) throw new Error("没有打开的项目");
      return encodeBackup(
        { ...state, editorSchemaVersion: EDITOR_SCHEMA_VERSION },
        viewFrom(state),
        await readBlobs(state.projectId),
      );
    },
    async restoreProject(text) {
      const restored = await decodeBackup(text);
      const { view, blobs, ...project } = restored;
      const id = crypto.randomUUID();
      await db.transaction("rw", db.projects, db.sessions, db.blobs, async () => {
        await db.projects.add({ ...rowFrom(id, project.name, project.config, project.lang), ...project });
        if (view) await db.sessions.add({
          ...view, projectId: id, history: [{ config: project.config, lang: project.lang }], historyIndex: 0,
        });
        await db.blobs.bulkAdd(blobs.map(({ logicalId, blob }) => ({
          id: `${id}:${logicalId}`, projectId: id, logicalId, blob,
        })));
      });
      set((state) => ({ projects: [...state.projects, { id, name: project.name }] }));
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

function readBlobs(projectId: string) {
  return db.blobs.where("projectId").equals(projectId).toArray();
}

async function readIconUrls(projectId: string, overrides: SkinOverrides): Promise<Record<string, string>> {
  const icons = await resolveIconBlobs(await readBlobs(projectId), overrides);
  return Object.fromEntries([...icons].map(([id, blob]) => [id, URL.createObjectURL(blob)]));
}

function replaceIconUrls(previous: Record<string, string>, next: Record<string, string>) {
  for (const url of Object.values(previous)) URL.revokeObjectURL(url);
  return next;
}

async function openEditor() {
  const boot = useEditor.getState();
  let rows = await db.projects.toArray();
  if (!rows.length) {
    const id = crypto.randomUUID();
    const config = loadSampleConfig();
    await db.projects.add(rowFrom(id, "远征示例", config, sampleLang));
    rows = await db.projects.toArray();
  }
  useEditor.setState({ projects: rows.map((row) => ({ id: row.id, name: row.name })), publicAssets: true });
  await boot.selectProject(rows.sort((a, b) => b.updatedAt - a.updatedAt)[0].id);
  useEditor.setState({ ready: true });
}

function scheduleProject() {
  const state = useEditor.getState();
  if (!state.projectId) return;
  const id = state.projectId;
  clearTimeout(projectTimers.get(id));
  projectTimers.set(id, setTimeout(() => {
    projectTimers.delete(id);
    void persistProject(state);
  }, 300));
}

async function persistProject(state: EditorState) {
  if (!state.projectId) return;
  await db.projects.update(state.projectId, {
    name: state.name,
    config: state.config,
    lang: state.lang,
    skinId: state.skinId,
    skinOverrides: state.skinOverrides,
    identity: state.identity,
    progressModeLocked: state.progressModeLocked,
    lockedModes: state.lockedModes,
    dismissedGuide: state.dismissedGuide,
    updatedAt: Date.now(),
  });
}

function viewFrom(state: EditorState) {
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
  };
}

async function persistSession(state: EditorState) {
  if (!state.projectId) return;
  await db.sessions.put({
    ...viewFrom(state),
    projectId: state.projectId,
    history: state.history,
    historyIndex: state.historyIndex,
  });
}

function rowFrom(id: string, name: string, config: QuestConfig, lang: LangPack): ProjectRow {
  const now = Date.now();
  return {
    id, name, editorSchemaVersion: EDITOR_SCHEMA_VERSION, config, lang,
    skinId: "prototype", identity: null, progressModeLocked: false, lockedModes: {},
    dismissedGuide: false, createdAt: now, updatedAt: now,
  };
}

function modeOf(state: EditorState) {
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

function findQuest(config: QuestConfig, id: string) {
  for (const campaign of config.campaigns) {
    const quest = campaign.quests.find((entry) => entry.id === id);
    if (quest) return quest;
  }
  return undefined;
}

function currentChapter(config: QuestConfig, campaignId: string, chapterId: string) {
  return config.campaigns.find((campaign) => campaign.id === campaignId)?.chapters.find((chapter) => chapter.id === chapterId);
}

function currentPage(config: QuestConfig, campaignId: string, chapterId: string, pageId: string) {
  return currentChapter(config, campaignId, chapterId)?.pages.find((page) => page.id === pageId);
}

function patchQuest(config: QuestConfig, id: string, patch: Partial<Quest>): QuestConfig {
  return mapQuests(config, "", (quest) => quest.id === id ? { ...quest, ...patch } : quest);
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

function uniqueId(prefix: string, used: Set<string>): string {
  let index = 1;
  while (used.has(`${prefix}_${index}`)) index++;
  return `${prefix}_${index}`;
}

function addKeys(lang: LangPack, key: string, value: string): LangPack {
  return { en_US: { ...lang.en_US, [key]: value }, zh_CN: { ...lang.zh_CN, [key]: value } };
}

export function currentEdges(state: Pick<EditorState, "config" | "campaignId" | "chapterId" | "pageId">) {
  return pageEdges(state.config, state.campaignId, state.chapterId, state.pageId);
}

export function polylineFor(state: Pick<EditorState, "config" | "campaignId">, edge: { from: string; to: string; waypoints?: { x: number; y: number }[] }) {
  const quests = currentQuests(state.config, state.campaignId);
  return edgePolyline(quests, edge);
}
