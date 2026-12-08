import type { LangPack } from "../schema/lang";
import { pageEdges } from "../schema/edges";
import { CANVAS_X, CANVAS_Y, frameSize, screenSize, SHELL_VERSION } from "../editor/geometry";
import { normalizeShape, questShape, type Chapter, type Page, type Quest, type QuestConfig } from "../schema/quest";
import { DETAIL_SLOTS } from "./detailUi";
import { CONTAINER_SLOTS, DETAIL_TOKEN, MODAL_SLOTS } from "./contract";

import type { PageBackground } from "./background";
import { createBookModals, type BookModal } from "./bookModals";

export type Action = { kind: string; id?: string };

export type PlacedAction = Action & {
  index: number;
  offset: [number, number];
  size: [number, number];
  shape?: string;
  icon?: string;
};

export type BuiltPage = {
  detailStart?: number;
  details?: { id: string; quest: Quest }[];
  campaignId: string;
  campaignTitleKey: string;
  chapterId: string;
  chapterTitleKey: string;
  chapterTitles: Record<string, string>;
  pageId: string;
  visibilityMode?: Page["visibilityMode"];
  layoutId: string;
  token: string;
  width: number;
  height: number;
  actions: Action[];
  edges: { from: string; to: string; texture: string; rect?: { x: number; y: number; width: number; height: number } }[];
  placed: PlacedAction[];
  screen: { width: number; height: number; footerY: number; sidebarH: number };
  background?: PageBackground;
};

export async function buildLayouts(config: QuestConfig, lang?: LangPack): Promise<{ pages: BuiltPage[]; tree: Record<string, unknown>; source: string; modals: BookModal[]; modalStart: number }> {
  const drafts: { page: Omit<BuiltPage, "layoutId" | "token" | "edges"> & { edges: { from: string; to: string }[] }; payload: unknown }[] = [];
  for (const campaign of config.campaigns) {
    const chapters = [...campaign.chapters].sort((left, right) => left.order - right.order);
    for (const chapter of chapters) {
      for (const page of chapter.pages) {
        const onPage = campaign.quests.filter((quest) => quest.chapterId === chapter.id && quest.pageId === page.id);
        const { actions, screen, placed } = pagePlacement(chapters, chapter, page, onPage);
        const edges = pageEdges(config, campaign.id, chapter.id, page.id);
        drafts.push({
          page: {
            campaignId: campaign.id,
            campaignTitleKey: campaign.titleKey,
            chapterId: chapter.id,
            chapterTitleKey: chapter.titleKey,
            chapterTitles: Object.fromEntries(chapters.map((entry) => [entry.id, entry.titleKey])),
            pageId: page.id,
            visibilityMode: page.visibilityMode,
            width: page.width,
            height: page.height,
            actions,
            edges,
            placed,
            screen,
          },
          payload: {
            shell: SHELL_VERSION,
            campaignId: campaign.id,
            chapterId: chapter.id,
            pageId: page.id,
            width: page.width,
            height: page.height,
            nodes: onPage
              .map((quest) => ({ id: quest.id, x: quest.x, y: quest.y, frameSize: quest.frameSize, shape: questShape(quest) }))
              .sort((left, right) => left.id.localeCompare(right.id)),
            edges: edges.map((edge) => ({ from: edge.from, to: edge.to, route: edge.route, waypoints: edge.waypoints ?? [] })),
          },
        });
      }
    }
  }
  const used = new Set<string>();
  const pages: BuiltPage[] = [];
  for (const draft of drafts) {
    let layoutId = (await sha256Hex(JSON.stringify(draft.payload))).slice(0, 16);
    let salt = 1;
    while (used.has(layoutId)) {
      layoutId = (await sha256Hex(JSON.stringify({ ...draft.payload as object, salt }))).slice(0, 16);
      salt++;
    }
    used.add(layoutId);
    const edges = draft.page.edges.map((edge, index) => ({
      from: edge.from,
      to: edge.to,
      texture: `edge_${layoutId}_${index}`,
    }));
    pages.push({ ...draft.page, layoutId, token: `TZGQ/v1/${layoutId}`, edges });
  }
  const detailStart = Math.max(1, ...pages.map(page => 1 + page.actions.length + page.edges.length));
  const modalStart = detailStart + DETAIL_SLOTS;
  const modals = createBookModals(config);
  if (modalStart + MODAL_SLOTS > CONTAINER_SLOTS) throw Error("任务书弹窗超出容器的 500 槽上限");
  for (const page of pages) {
    const quests = config.campaigns.find(campaign => campaign.id === page.campaignId)!.quests;
    page.detailStart = detailStart;
    page.details = page.actions.flatMap((action, index) => action.kind === "quest" ?
      [{ id: `${page.layoutId}-${index}`, quest: quests.find(quest => quest.id === action.id)! }] : []);
  }
  const tree: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const page of pages) {
    tree[page.campaignId] ??= {};
    tree[page.campaignId][page.chapterId] ??= {};
    tree[page.campaignId][page.chapterId][page.pageId] = {
      token: page.token,
      detailStart,
      details: Object.fromEntries(page.details!.map(({ id, quest }) => [quest.id, id])),
      actions: page.actions.map((action) => (action.id ? { kind: action.kind, id: action.id } : { kind: action.kind })),
      edges: page.edges.map(({ from, to, texture }) => ({ from, to, texture })),
    };
  }
  const questTitles = Object.fromEntries(config.campaigns.map(campaign => [
    campaign.id,
    Object.fromEntries(campaign.quests.map(quest => [
      quest.id,
      lang?.zh_CN[quest.titleKey] || lang?.en_US[quest.titleKey] || quest.id,
    ])),
  ]));
  const json = JSON.stringify(tree);
  const source = `export const detailToken = ${JSON.stringify(DETAIL_TOKEN)};\nexport const layouts = JSON.parse(${JSON.stringify(json)});\nexport const questTitles = ${JSON.stringify(questTitles)};\n`;
  return { pages, tree, source: source + `export const modalStart = ${modalStart};\nexport const bookModals = ${JSON.stringify(modals)};\n`, modals, modalStart };
}

export function pagePlacement(chapters: Chapter[], chapter: Chapter, page: Page, quests: Quest[]) {
  const actions = actionsFor([...chapters].sort((a, b) => a.order - b.order), chapter, page, quests);
  const screen = screenSize(page.width, page.height, chapters.length);
  return { actions, screen, placed: place(actions, quests, chapters, screen) };
}

function actionsFor(
  chapters: { id: string; order: number }[],
  chapter: { id: string; pages: { id: string }[] },
  page: { id: string },
  quests: { id: string }[],
): Action[] {
  const actions: Action[] = chapters.map((entry) => ({ kind: "chapter", id: entry.id }));
  for (const quest of quests) actions.push({ kind: "quest", id: quest.id });
  const index = chapter.pages.findIndex((entry) => entry.id === page.id);
  if (index > 0) actions.push({ kind: "prev" });
  if (index < chapter.pages.length - 1) actions.push({ kind: "next" });
  actions.push({ kind: "back" }, { kind: "list" }, { kind: "claim_all" }, { kind: "close" });
  return actions;
}

function place(
  actions: Action[],
  quests: { id: string; x: number; y: number; frameSize?: number; shape?: string; icon: string }[],
  chapters: Chapter[],
  screen: { width: number; footerY: number },
): PlacedAction[] {
  let chapterIndex = 0;
  let footerIndex = 0;
  return actions.map((action, index) => {
    const quest = action.kind === "quest" ? quests.find((entry) => entry.id === action.id) : undefined;
    let offset: [number, number] = [6, 173];
    let size: [number, number] = [46, 21];
    if (action.kind === "chapter") {
      offset = [6, CANVAS_Y + 23 + chapterIndex * 23];
      size = [76, 21];
      chapterIndex++;
    } else if (action.kind === "quest" && quest) {
      const pixels = frameSize(quest);
      offset = [CANVAS_X + quest.x - pixels / 2, CANVAS_Y + quest.y - pixels / 2];
      size = [pixels, pixels];
    } else if (action.kind === "close") {
      offset = [screen.width - 20, 4];
      size = [16, 16];
    } else {
      offset = [6 + footerIndex * 48, screen.footerY];
      size = [46, 21];
      footerIndex++;
    }
    return {
      ...action,
      index,
      offset,
      size,
      shape: quest ? normalizeShape(quest.shape) : undefined,
      icon: quest?.icon ?? (action.kind === "chapter" ? chapters.find(({ id }) => id === action.id)?.icon : undefined),
    };
  });
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
