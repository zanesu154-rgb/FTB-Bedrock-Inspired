import { closableQuests, exclusivePeers } from "../schema/exclusive";
import { journalRelated } from "./journalLinks";
import type { RelatedRows } from "./relatedUi";
import { relatedRowCount, relatedSetup, type RelatedSetup } from "../schema/related";
import { JOURNAL_FIRST_ROW } from "./journal";
import { namedPageKey, pageHints } from "./pageTitles";
import { uiText } from "../i18n/messages";
import type { LangPack } from "../schema/lang";
import { exportedEdges } from "../schema/edges";
import { pageNodes, type PageNode } from "../schema/links";
import { CANVAS_X, CANVAS_Y, frameSize, screenSize, SHELL_VERSION } from "../editor/geometry";
import { normalizeShape, questShape, type Chapter, type ChapterGroup, type Page, type Quest, type QuestConfig } from "../schema/quest";
import { DETAIL_SLOTS, detailSlotCount } from "./detailUi";
import { blockSlotCount } from "../schema/questStructures";
import { RELATED_SLOTS } from "../schema/related";
import { BOUNTY_ACTION_SLOTS, BOUNTY_METADATA_SLOTS } from "../schema/bounty";
import { CONTAINER_SLOTS, DETAIL_TOKEN, MODAL_SLOTS } from "./contract";

import type { PageBackground } from "./background";
import { createBookModals, type BookModal } from "./bookModals";

export type Action = { kind: string; id?: string; group?: string; collapsed?: boolean;
  /** Sidebar only: the chapter is hidden until unlocked, so it may take no row. Not written to layout.js. */
  mayHide?: boolean };

/**
 * Sidebar order: ungrouped chapters first, then each group (in its array order) as a header followed by its
 * chapters. Groups without chapters are left out. Chapters keep their `order` inside each part.
 */
export function sidebarEntries(chapters: readonly { id: string; order: number; group?: string; hiddenUntilUnlocked?: boolean; requires?: unknown }[],
  groups: readonly ChapterGroup[] = []): Action[] {
  const sorted = [...chapters].sort((a, b) => a.order - b.order);
  const known = new Set(groups.map(group => group.id));
  const hide = (chapter: typeof sorted[number]) => chapter.hiddenUntilUnlocked && chapter.requires ? { mayHide: true } : {};
  const entries: Action[] = sorted.filter(chapter => !chapter.group || !known.has(chapter.group))
    .map(chapter => ({ kind: "chapter", id: chapter.id, ...hide(chapter) }));
  for (const group of groups) {
    const members = sorted.filter(chapter => chapter.group === group.id);
    if (!members.length) continue;
    entries.push({ kind: "group", id: group.id, ...(group.collapsed ? { collapsed: true } : {}) });
    for (const chapter of members) entries.push({ kind: "chapter", id: chapter.id, group: group.id, ...hide(chapter) });
  }
  return entries;
}

export type PlacedAction = Action & {
  index: number;
  offset: [number, number];
  size: [number, number];
  shape?: string;
  icon?: string;
};

export type BuiltPage = {
  /** Static lines and node order shared by JSON UI, preview and the chest slot map. */
  flow?: { nodes: Quest[]; page: Page; texture?: string };
  related?: Record<string, string[]>;
  /** Quests of other pages shown here. They use the details of their own page. */
  links?: PageNode[];
  detailStart?: number;
  /** Set when a quest or bounty has more than six conditions or rewards; DETAIL_SLOTS otherwise. */
  detailSlots?: number;
  /** Where the blocks of block pictures start among these slots, in books that have some. */
  blockSlot?: number;
  /** `rivals` and `closable` exist only for "choose only one" quests and what follows them. */
  details?: { id: string; quest: Quest; rivals?: Quest[]; closable?: boolean; related?: RelatedRows }[];
  /** Quests whose details list other quests, for the script. */
  sections?: Record<string, RelatedSetup>;
  campaignId: string;
  campaignTitleKey: string;
  chapterId: string;
  chapterTitleKey: string;
  chapterColor?: string;
  chapterTitles: Record<string, string>;
  groupTitles?: Record<string, string>;
  pageId: string;
  pageTitleKey?: string;
  pageHints?: ReturnType<typeof pageHints>;
  skippableChapter?: boolean;
  visibilityMode?: Page["visibilityMode"];
  layoutId: string;
  token: string;
  width: number;
  height: number;
  actions: Action[];
  edges: { from: string; to: string; decorative?: true; texture: string; rect?: { x: number; y: number; width: number; height: number };
    /** States drawn again above the other lines, because this line shares a stretch with one of them. */
    raised?: ("active" | "complete")[] }[];
  placed: PlacedAction[];
  screen: { width: number; height: number; footerY: number; sidebarH: number };
  background?: PageBackground;
  backgroundLayers?: PageBackground[];
};

export function containerSlots(actionsAndEdges: number, bounty: boolean, detailSlots: number = DETAIL_SLOTS) {
  return 1 + Math.max(actionsAndEdges, bounty ? BOUNTY_ACTION_SLOTS : 0) + detailSlots + MODAL_SLOTS
    + (bounty ? BOUNTY_METADATA_SLOTS : 0);
}

export async function buildLayouts(config: QuestConfig, lang?: LangPack, journal = false): Promise<{ pages: BuiltPage[]; tree: Record<string, unknown>; source: string; modals: BookModal[]; modalStart: number; detailStart: number; detailSlots: number }> {
  const flowchart = journal && config.journalFlowchart !== false;
  const drafts: { page: Omit<BuiltPage, "layoutId" | "token" | "edges"> & { edges: { from: string; to: string; decorative?: true }[] }; payload: unknown }[] = [];
  for (const campaign of config.campaigns) {
    const related = journal ? journalRelated(campaign, lang) : {};
    const chapters = [...campaign.chapters].sort((left, right) => left.order - right.order);
    for (const chapter of chapters) {
      for (const [index, page] of chapter.pages.entries()) {
        const onPage = pageNodes(campaign, chapter.id, page.id);
        const links = onPage.filter(node => node.link);
        const { actions, screen, placed } = pagePlacement(chapters, chapter, page, onPage, campaign.chapterGroups);
        const edges = journal && !flowchart ? [] : exportedEdges(config, campaign.id, chapter.id, page.id);
        drafts.push({
          page: {
            campaignId: campaign.id,
            campaignTitleKey: campaign.titleKey,
            chapterId: chapter.id,
            chapterTitleKey: chapter.titleKey,
            ...(journal && chapter.color ? { chapterColor: chapter.color } : {}),
            chapterTitles: Object.fromEntries(chapters.map((entry) => [entry.id, entry.titleKey])),
            groupTitles: Object.fromEntries((campaign.chapterGroups ?? []).map((group) => [group.id, group.titleKey])),
            pageId: page.id,
            pageTitleKey: namedPageKey(page, lang),
            pageHints: pageHints(chapter.pages, index, lang),
            skippableChapter: chapter.pages.some(p => p.skipWhenEmpty),
            visibilityMode: page.visibilityMode,
            width: page.width,
            height: page.height,
            ...(journal ? { related: Object.fromEntries(onPage.filter(q => related[q.id]).map(q => [q.id, related[q.id]])) } : {}),
            ...(flowchart ? { flow: { nodes: onPage, page: { ...page, edges } } } : {}),
            ...(links.length ? { links } : {}),
            actions,
            edges: journal ? [] : edges,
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
            edges: edges.map((edge) => ({ from: edge.from, to: edge.to, decorative: edge.decorative, route: edge.route, waypoints: edge.waypoints ?? [] })),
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
      ...(edge.decorative ? { decorative: true as const } : {}),
      texture: `edge_${layoutId}_${index}`,
    }));
    const flow = draft.page.flow;
    if (flow?.page.edges?.length) flow.texture = `textures/tzgq/journal/flow_${layoutId}`;
    pages.push({ ...draft.page, layoutId, token: `TZGQ/v1/${layoutId}`, edges });
  }
  // Journal rows are shared across the campaign. Reserve a pinned header + three
  // pins, and use the journal's paging buttons for books larger than one container.
  const detailSlots = detailSlotCount(config);
  const blockSlots = blockSlotCount(config);
  const blockSlot = detailSlots - blockSlots - (config.campaigns.some(campaign => campaign.quests.some(quest => quest.related)) ? RELATED_SLOTS : 0);
  const rowCapacity = CONTAINER_SLOTS - detailSlots - MODAL_SLOTS - (config.bounties?.length ? BOUNTY_METADATA_SLOTS : 0);
  const detailStart = Math.max(config.bounties?.length ? BOUNTY_ACTION_SLOTS + 1 : 1, journal
    ? Math.min(rowCapacity, JOURNAL_FIRST_ROW + Math.max(0, ...config.campaigns.map(c => c.chapters.length + c.quests.reduce((sum, quest) => sum + 1 + (quest.links?.length ?? 0), 0) + 4)))
    : Math.max(1, ...pages.map(page => 1 + page.actions.length + page.edges.length)));
  // Flow nodes reuse slots 1..detailStart-1 while the list is hidden. Unlike
  // the list, a single authored page cannot be split across containers.
  if (pages.some(page => page.flow && page.flow.nodes.length >= detailStart)) throw Error(uiText("error.layout.76"));
  const modalStart = detailStart + detailSlots;
  const modals = createBookModals(config, journal);
  if (containerSlots(detailStart - 1, !!config.bounties?.length, detailSlots) > CONTAINER_SLOTS) throw Error(uiText("error.layout.76"));
  for (const page of pages) {
    const campaign = config.campaigns.find(campaign => campaign.id === page.campaignId)!;
    const closable = closableQuests(campaign);
    page.detailStart = detailStart;
    if (detailSlots !== DETAIL_SLOTS) page.detailSlots = detailSlots;
    if (blockSlots) page.blockSlot = blockSlot;
    page.details = page.actions.flatMap((action, index) => {
      if (action.kind !== "quest" || page.links?.some(node => node.id === action.id)) return [];
      const quest = campaign.quests.find(quest => quest.id === action.id)!;
      const rivals = exclusivePeers(campaign, quest);
      const setup = relatedSetup(campaign, quest, lang);
      if (setup) (page.sections ??= {})[quest.id] = setup;
      return [{ id: `${page.layoutId}-${index}`, quest, ...(setup ? { related: { rows: relatedRowCount(quest, setup), second: !!setup.deps && !!setup.quests } } : {}), ...(rivals.length ? { rivals } : {}), ...(closable.has(quest.id) ? { closable: true } : {}) }];
    });
    if (journal) {
      page.actions = [];
      page.placed = [];
    }
  }
  const detailIds = new Map(pages.flatMap(page => page.details!.map(({ id, quest }) => [`${page.campaignId}/${quest.id}`, id])));
  const tree: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const page of pages) {
    tree[page.campaignId] ??= {};
    tree[page.campaignId][page.chapterId] ??= {};
    tree[page.campaignId][page.chapterId][page.pageId] = {
      token: page.token,
      ...(journal ? { journal: true } : {}),
      ...(page.flow ? { flow: page.flow.nodes.map(node => node.id) } : {}),
      ...(page.related && Object.keys(page.related).length ? { related: page.related } : {}),
      ...(page.sections ? { sections: page.sections } : {}),
      detailStart,
      ...(page.detailSlots ? { detailSlots } : {}),
      details: Object.fromEntries([...page.details!.map(({ id, quest }) => [quest.id, id]),
        ...(page.links ?? []).map(({ id }) => [id, detailIds.get(`${page.campaignId}/${id}`)])]),
      ...(page.links ? { links: Object.fromEntries(page.links.map(({ id, link }) => [id, {
        ...(link!.shape ? { shape: normalizeShape(link!.shape) } : {}), ...(link!.hideUntilOriginal ? { hide: true } : {}) }])) } : {}),
      actions: page.actions.map(({ kind, id, group, collapsed }) => ({ kind, ...(id ? { id } : {}), ...(group ? { group } : {}), ...(collapsed ? { collapsed } : {}) })),
      edges: page.edges.map(({ from, to, texture, decorative }) => ({ from, to, texture, decorative })),
    };
  }
  const json = JSON.stringify(tree);
  const source = `export const detailToken = ${JSON.stringify(DETAIL_TOKEN)};\nexport const layouts = JSON.parse(${JSON.stringify(json)});\n`;
  return { pages, tree, source: source + `export const modalStart = ${modalStart};\nexport const bookModals = ${JSON.stringify(modals)};\n`, modals, modalStart, detailStart, detailSlots };
}

export function pagePlacement(chapters: Chapter[], chapter: Chapter, page: Page, quests: Quest[], groups?: readonly ChapterGroup[]) {
  const actions = actionsFor(sidebarEntries(chapters, groups), chapter, page, quests);
  const screen = screenSize(page.width, page.height, chapters.length);
  return { actions, screen, placed: place(actions, quests, chapters, screen) };
}

function actionsFor(
  sidebar: Action[],
  chapter: { id: string; pages: { id: string }[] },
  page: { id: string },
  quests: { id: string }[],
): Action[] {
  const actions: Action[] = [...sidebar];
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
    if (action.kind === "chapter" || action.kind === "group") {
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
