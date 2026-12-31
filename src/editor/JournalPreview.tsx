import { relatedNeedKey, type RelatedRow } from "../schema/related";
import { isAt, linkedNode, pageNodes, placeOf, type PageNode } from "../schema/links";
import { createPortal } from "react-dom";
import { useLayoutEffect, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { QuestState } from "../export/contract";
import { useSnapToPixels } from "./snapToPixels";
import { usePixelRatio } from "../ui/usePixelRatio";
import { RecipeCanvas } from "./RecipePicture";
import { currentQuestId, formerIds, questKey } from "./questIdentity";
import { DetailEditor, type DetailTarget, type JournalFields } from "./DetailEditor";
import { conditionArt, rewardArt, rewardCountText } from "../export/detailUi";
import {
  journalColor, journalLines, JOURNAL_BOOK, JOURNAL_CLIP, JOURNAL_CORNER, JOURNAL_LEFT_CONTENT,
  JOURNAL_MAX_LINES, JOURNAL_RIBBON, JOURNAL_RIBBONS, JOURNAL_RIGHT_CONTENT,
  JOURNAL_RIGHT_PAGE, JOURNAL_WRAP, stampColors, slotCount,
} from "../export/journal";
import { textWidth, TOOLTIP_MAX_WIDTH, wrapTooltipText } from "../export/tooltipText";
import { lotteryAnimated } from "../export/lottery";
import { tooltipBounds, rewardTooltipExtra } from "../export/detailUi";
import { publicUrl } from "../publicUrl";
import { structureView } from "../guide/structure";
import { allStructures, structureRoom } from "../schema/questStructures";
import { StructureArt } from "./StructureArt";
import { registered } from "../i18n/registry";
import { defaultText } from "../i18n/messages";
import { uiText } from "../ui/siteLanguage";
import type { Campaign, Chapter, Quest, QuestVisibility } from "../schema/quest";
import { journalLang } from "../skin/journalLang";
import { vanillaTextureUrl } from "../skin/itemArt";
import { useEditor } from "../store/editorStore";
import { conditionProgressText } from "./EntryVisuals";
import { useCarouselIcon } from "./entityArtMotion";
import { McText, stripFormatting } from "./mcText";
import { resolveProjectText } from "../schema/projectText";
import type { Texture } from "./UiTexture";
import type { BuiltPage } from "../export/layout";
import { journalFlowView, type FlowView } from "./journalFlow";
import "./journalPreview.css";

type Props = {
  edit?: { quest: Quest; phone: boolean; select: (quest: Quest) => void; target?: DetailTarget };
  /** Shows the bounty board instead of a campaign: rarities take the place of chapters. */
  board?: {
    titleKey: string;
    ink: (rarity: string) => string;
    note: (id: string) => string | undefined;
    /** Rarities in use; only these get a bookmark. */
    ribbons: readonly string[];
    /** The board's own page. It replaces the bounty on the right while it is open. */
    info: { open: boolean; select: () => void; page: ReactNode };
    /** The list of pools, which can take the place of the bounties. */
    pools: {
      open: boolean;
      show: (open: boolean) => void;
      rows: { id: string; name: string; selected: boolean }[];
      select: (id: string) => void;
      add?: () => void;
      page: ReactNode;
    };
    /** Adds a bounty of this rarity; missing at the limit. */
    add?: (rarity: string) => void;
    /** Settings below a bounty's rewards. */
    settings: ReactNode;
  };
  /** Edit view: adds a quest to the end of this chapter. */
  addQuest?: (chapterId: string) => void;
  /** Player view: reports the opened quest so the sidebar can follow. */
  follow?: (quest: Quest) => void;
  flowPages?: BuiltPage[];
  drawFlow?: (view: FlowView) => ReactNode;
  claimed?: (quest: Quest, index: number) => boolean;
  campaign: Campaign;
  campaigns?: Campaign[];
  hasBounty?: boolean;
  openSeries?: () => void;
  openCampaign?: (id: string) => void;
  openReward?: (questId: string, index: number) => void;
  related: Record<string, string[]>;
  details: { id: string; quest: Quest }[];
  textures: ReadonlyMap<string, Texture>;
  text: (key: string) => string;
  icon: (id: string) => string | null | undefined;
  /** A condition's target art and a quest's carousel, matching the exported pack. */
  conditionIcon: (condition: Quest["conditions"][number]) => { id?: string; icon?: string | null; sequence?: readonly string[] };
  questFrames: (quest: Quest) => readonly string[] | undefined;
  /** Takes the row's node: a linked quest can be hidden on one page and shown on another. */
  visibility: (quest: PageNode) => QuestVisibility;
  status: (quest: Quest) => QuestState;
  /** Set on "choose only one" quests, and on whatever a simulated choice closed. */
  route?: (quest: Quest) => "pick" | "closed" | undefined;
  /** Rows of the quest's related section. */
  section?: (quest: Quest) => RelatedRow[];
  unlocked: (chapter: Chapter) => boolean;
  pinned: Quest[];
  togglePin: (quest: Quest) => void;
  checkOrClaim: (quest: Quest) => void;
  contextQuest?: (id: string, x: number, y: number) => void;
  close: () => void;
};

const filters = ["all", "complete", "active"] as const;
const prefix = "textures/tzgq/journal/journal_";
const ROW = 11;
const EXTRA = 10;
const RIBBON_TAIL = 4;

/** Line count follows the project's main language, using the same wrap as export. */
export function journalPreviewLines(primary: string, width: number) {
  return journalLines(stripFormatting(primary), width).split("\n").length;
}

/** Same width journalUi uses: the widest registered translation, not the preview language. */
export function journalFilterWidth(id: "all" | "done" | "active") {
  const key = "tzgq.ui.journal_" + id;
  return Math.max(...registered.map(({ id: locale }) => textWidth(journalLang(locale)[key] ?? "")));
}

export function journalFilterRing(id: "all" | "done" | "active") {
  return Math.min(37, journalFilterWidth(id) + 8);
}

/** Keep the journal line cap while allowing translations to use additional rows. */
export function journalPreviewNameLines(shown: string, width: number, maxLines: number) {
  const wrapped = journalLines(stripFormatting(shown), width).split("\n");
  if (wrapped.length <= maxLines) return wrapped;
  return [...wrapped.slice(0, maxLines - 1), wrapped.slice(maxLines - 1).join(" ")];
}

export function journalHighlightWidth(lines: string[], width: number) {
  return Math.min(width, Math.max(0, ...lines.map(line => textWidth(line)))) + 4;
}

const STAMP_PANEL = { x: JOURNAL_RIGHT_CONTENT.width - 55, y: 0, width: 50, height: 12 };
const STAMP_TEXT_HEIGHT = 10;
const FILTER_CELL = { width: 37, height: 21, bottom: 17 };

const bookVars = {
  "--journal-book-w": JOURNAL_BOOK[0] + "px",
  "--journal-book-h": JOURNAL_BOOK[1] + "px",
  "--journal-left-x": JOURNAL_LEFT_CONTENT.x + "px",
  "--journal-left-y": JOURNAL_LEFT_CONTENT.y + "px",
  "--journal-left-w": JOURNAL_LEFT_CONTENT.width + "px",
  "--journal-left-h": JOURNAL_LEFT_CONTENT.height + "px",
  "--journal-right-x": JOURNAL_RIGHT_PAGE.x + "px",
  "--journal-right-y": JOURNAL_RIGHT_PAGE.y + "px",
  "--journal-right-w": JOURNAL_RIGHT_PAGE.right - JOURNAL_RIGHT_PAGE.x + "px",
  "--journal-right-h": JOURNAL_RIGHT_PAGE.bottom - JOURNAL_RIGHT_PAGE.y + "px",
  "--journal-detail-x": JOURNAL_RIGHT_CONTENT.x - JOURNAL_RIGHT_PAGE.x + "px",
  "--journal-detail-y": JOURNAL_RIGHT_CONTENT.y - JOURNAL_RIGHT_PAGE.y + "px",
  "--journal-detail-w": JOURNAL_RIGHT_CONTENT.width + "px",
  "--journal-detail-h": JOURNAL_RIGHT_CONTENT.height + "px",
  "--journal-clip-x": JOURNAL_CLIP.centerX - JOURNAL_CLIP.width / 2 + "px",
  "--journal-clip-y": JOURNAL_RIGHT_PAGE.y + JOURNAL_CLIP.bite - JOURNAL_CLIP.height + "px",
  "--journal-clip-w": JOURNAL_CLIP.width + "px",
  "--journal-clip-h": JOURNAL_CLIP.height + "px",
  "--journal-corner": JOURNAL_CORNER.width + "px",
  "--journal-ribbon-top": JOURNAL_RIBBON.top + "px",
  "--journal-ribbon-pitch": JOURNAL_RIBBON.pitch + "px",
  "--journal-ribbon-collapsed": JOURNAL_RIBBON.collapsed + "px",
  "--journal-ribbon-selected": JOURNAL_RIBBON.selected + "px",
  "--journal-ribbon-w": "14px",
  "--journal-ribbon-face": "22px",
  "--journal-ribbon-tail": RIBBON_TAIL + "px",
  "--journal-ribbon-tail-art": 22 * RIBBON_TAIL + "px", // stretches one column over the tail
  "--journal-chapter-gap": "6px",
  "--journal-open-gap": "1px",
  "--journal-condition-h": "23px",
  "--journal-bar-w": "60px",
  "--journal-bar-h": "3px",
  "--journal-action-w": "38px",
  "--journal-action-h": "11px",
  "--journal-slot": "18px",
  "--journal-dialog-h": "84px",
  "--journal-dialog-pad": "8px",
  "--journal-dialog-button": "16px",
  "--journal-filter-ring": "37px",
  "--journal-filter-w": FILTER_CELL.width + "px",
  "--journal-filter-h": FILTER_CELL.height + "px",
  "--journal-filter-y": JOURNAL_LEFT_CONTENT.height - FILTER_CELL.bottom + "px",
  "--journal-stamp-x": STAMP_PANEL.x + "px",
  "--journal-stamp-w": STAMP_PANEL.width + "px",
  "--journal-stamp-h": STAMP_PANEL.height + "px",
  "--journal-wrap-quest": JOURNAL_WRAP.quest + "px",
  "--journal-wrap-chapter": JOURNAL_WRAP.chapter + "px",
  "--journal-dialog-w": "192px",
  "--journal-row": ROW + "px",
  "--journal-extra": EXTRA + "px",
} as CSSProperties;

export function JournalPreview(props: Props) {
  const { campaign, text, status, visibility, unlocked, pinned, textures } = props;
  const lang = useEditor(state => state.lang);
  const siteLocale = useEditor(state => state.siteLocale);
  const [flow, setFlow] = useState<Pick<Quest, "chapterId" | "pageId">>();
  const [linked, setLinked] = useState<Set<string>>();
  const [scope, setScope] = useState<string>();
  const [filter, setFilter] = useState<typeof filters[number]>("all");
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const selection = useEditor(state => state.selection);
  const chapterId = useEditor(state => state.chapterId);
  const pageId = useEditor(state => state.pageId);
  const [chosen, setSelected] = useState<string | undefined>(() => selection?.kind === "quest" ? selection.id : undefined);
  const selected = chosen && currentQuestId(chosen);
  const [confirm, setConfirm] = useState<{ quest: Quest; prompt: string }>();
  const campaigns = props.campaigns ?? [campaign];
  const book = useRef<HTMLDivElement>(null);
  useSnapToPixels(book, ".journal-state");
  const pixelRatio = usePixelRatio();
  const chapters = [...campaign.chapters].sort((a, b) => a.order - b.order);
  const pools = props.board?.pools;
  const scoped = pools?.open ? undefined : chapters.find(c => scope === c.id && unlocked(c));
  const matches = (quest: PageNode) => {
    const state = status(quest);
    return (!linked || linked.has(quest.id)) && (!scoped || placeOf(quest).chapterId === scoped.id) && visibility(quest) !== "hidden" &&
      (filter === "all" || state === filter || (filter === "complete" && state === "claimable"));
  };
  const pinIds = new Set(pinned.map(q => q.id));
  const groups = [{ id: "@pins", locked: false, label: text("tzgq.ui.pinned"), titleKey: "", rows: pinned.filter(matches) }];
  const pageTasks = new Map<string, PageNode[]>();
  for (const quest of campaign.quests) {
    if (pinIds.has(quest.id)) continue;
    // A linked quest gets one row in every other chapter that shows it, and none beside its own.
    const listed = new Set([quest.chapterId]);
    const links = (quest.links ?? []).map(link => linkedNode(quest, link)).filter(node =>
      matches(node) && !listed.has(node.link!.chapterId) && listed.add(node.link!.chapterId));
    for (const node of [...matches(quest) ? [quest] : [], ...links]) {
      const { chapterId, pageId } = placeOf(node);
      const key = chapterId + "/" + pageId;
      if (!pageTasks.has(key)) pageTasks.set(key, []);
      pageTasks.get(key)!.push(node);
    }
  }
  for (const chapter of chapters) {
    const locked = !unlocked(chapter);
    if ((scoped && chapter !== scoped) || (locked && (linked || chapter.hiddenUntilUnlocked))) continue;
    const rows = locked ? [] : chapter.pages.flatMap(p => pageTasks.get(chapter.id + "/" + p.id) ?? []);
    groups.push({ id: chapter.id, label: text(chapter.titleKey), titleKey: chapter.titleKey, locked, rows });
  }
  const visible = groups.flatMap(g => folded.has(g.id) ? [] : g.rows).filter(q => visibility(q) === "visible");
  const info = props.board?.info;
  const isHere = (q: PageNode) => isAt(placeOf(q), chapterId, pageId);
  const quest: PageNode | undefined = info?.open || pools?.open ? undefined : props.edit?.quest ??
    visible.find(q => q.id === selected && isHere(q)) ?? visible.find(q => q.id === selected) ?? visible[0];
  // A bounty opened elsewhere, or moved to another rarity, stays listed under the open bookmark.
  useEffect(() => {
    if (!props.board || !quest) return;
    setScope(current => current && quest.chapterId);
    setFolded(current => current.has(quest.chapterId) ? new Set([...current].filter(id => id !== quest.chapterId)) : current);
  }, [quest?.id, quest?.chapterId]);
  // Follow the sidebar: show the selected quest, else one on the current page, and make sure the list includes it.
  useEffect(() => {
    if (props.board) return;
    const here = pageNodes(campaign, chapterId, pageId);
    const onPage = (q: PageNode) => isHere(q) && visibility(q) === "visible";
    const target = selection?.kind === "quest" ? here.find(q => q.id === selection.id) ?? campaign.quests.find(q => q.id === selection.id)
      : quest && onPage(quest) ? quest : here.find(onPage);
    const home = target && placeOf(target).chapterId;
    // The sidebar picks the range: a series shows every quest, a chapter or page pulls out its bookmark.
    if (selection?.kind === "campaign" || selection?.kind === "chapter" || selection?.kind === "page") {
      setLinked(undefined);
      setScope(selection.kind === "campaign" ? undefined : chapterId);
    }
    if (!target || visibility(target) !== "visible" || !home || !chapters.some(c => c.id === home && unlocked(c))) return;
    setSelected(target.id);
    if (matches(target) && !folded.has(home)) return;
    setLinked(undefined);
    setFilter("all");
    setScope(current => current && home);
    setFolded(current => new Set([...current].filter(id => id !== home)));
  }, [selection, chapterId, pageId]);
  const open = (target: PageNode) => {
    book.current?.querySelector<HTMLElement>(".detail-inline")?.blur();
    if (props.edit) props.edit.select(target);
    else {
      setSelected(target.id);
      props.follow?.(target);
    }
  };
  /** Opens a related quest. The list changes only when it hides that quest, as in game. */
  const jump = (target: Quest) => {
    if (!matches(target) || folded.has(target.chapterId)) {
      setLinked(undefined);
      setFilter("all");
      setScope(current => current && target.chapterId);
      setFolded(new Set([...folded].filter(id => id !== target.chapterId && id !== "@pins")));
    }
    open(target);
  };
  const chart = flow && !props.edit && quest && props.flowPages?.find(p => p.chapterId === flow.chapterId && p.pageId === flow.pageId);
  useEffect(() => {
    if (!quest || chart) return;
    book.current?.querySelector(`[data-journal-quest="${CSS.escape(quest.id)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [quest?.id, chart]);
  const links = quest && props.related[quest.id];
  const related = links && campaign.quests.filter(q =>
    (links.includes("quest:" + q.id) || links.includes("page:" + q.pageId) || links.includes("chapter:" + q.chapterId)) &&
    chapters.some(ch => ch.id === q.chapterId && unlocked(ch)) && visibility(q) !== "hidden");
  const showRelated = () => {
    setScope(undefined);
    setFolded(new Set());
    setFilter("all");
    setLinked(new Set(related?.map(q => q.id)));
  };
  // A filtered list could hide the quest right after it is added.
  const addsQuests = !!props.addQuest && filter === "all" && !linked;
  const label = (id: string) => text("tzgq.ui.journal_" + (id === "complete" ? "done" : id));
  const scopeTitle = linked ? label("related") : scoped ? text(scoped.titleKey) : props.board ? text(props.board.titleKey) : label("all_quests");
  const shownFilters = props.board ? filters.filter(id => id !== "complete") : filters;
  const art = (id: string) => textures.get(prefix + id)?.url;
  const sprites: Record<string, string> = { ...(bookVars as Record<string, string>) };
  textures.forEach(({ url }, key) => {
    if (key.startsWith(prefix)) sprites["--j-" + key.slice(prefix.length)] = 'url("' + url + '")';
  });
  const primary = (key: string) => resolveProjectText(lang, siteLocale, key).value || text(key);
  const fold = (id: string) => setFolded(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const ask = (target: Quest, prompt: string) => setConfirm({ quest: target, prompt });
  const closeFlow = () => setFlow(undefined);
  const dialog = chart && quest && props.drawFlow?.(journalFlowView(chart, chapters, {
    visibility, status, text, unlocked, close: closeFlow,
    navigate: (chapterId, pageId) => setFlow({ chapterId, pageId }),
    pick: target => {
      const home = placeOf(target).chapterId;
      setScope(home);
      setFilter("all");
      setLinked(undefined);
      setFolded(current => {
        const next = new Set(current);
        next.delete(home);
        next.delete("@pins");
        return next;
      });
      open(target);
      closeFlow();
    },
  }));
  return <><div className="journal-book" inert={!!dialog} data-editing={props.edit ? "" : undefined} ref={book} style={{ ...sprites, ...wholePixels(pixelRatio) } as CSSProperties}>
    {chapters.filter(c => !props.board || props.board.ribbons.includes(c.id)).slice(0, JOURNAL_RIBBONS).map((chapter, i) => {
      const enabled = unlocked(chapter);
      if (!enabled && chapter.hiddenUntilUnlocked) return null;
      const active = scoped === chapter;
      return <button key={chapter.id} className="journal-ribbon" data-journal-ribbon={chapter.id}
        aria-pressed={active} disabled={!enabled} title={text(chapter.titleKey)} aria-label={text(chapter.titleKey)}
        style={{ top: `calc(var(--journal-ribbon-top) + ${i} * var(--journal-ribbon-pitch))`, backgroundColor: journalColor(i, chapter.color) }}
        onClick={() => {
          setLinked(undefined);
          setScope(active ? undefined : chapter.id);
          if (folded.has(chapter.id)) fold(chapter.id);
          // Opening another chapter also opens its first quest, so the sidebar and the right page stay in step.
          const first = !active && (!quest || placeOf(quest).chapterId !== chapter.id) && chapter.pages.flatMap(p => pageNodes(campaign, chapter.id, p.id).filter(q =>
            visibility(q) === "visible" &&
            (filter === "all" || status(q) === filter || filter === "complete" && status(q) === "claimable")))[0];
          if (first) open(first);
        }} />;
    })}
    <div className="journal-list">
      {campaigns.length + (props.hasBounty ? 1 : 0) >= 2
        ? <button type="button" className="journal-series" data-journal-series="" title={stripFormatting(scopeTitle)} style={{ color: scoped && props.board?.ink(scoped.id) }}
          onClick={() => {
            book.current?.querySelector<HTMLElement>(".detail-inline")?.blur();
            props.openSeries?.();
          }}>
          <span className="journal-series-name"><McText text={scopeTitle} /></span>
        </button>
        : <strong><McText text={scopeTitle} /></strong>}
      <i className="journal-top-dots" />
      <div className="journal-scroll">
        {pools?.open && <div className="journal-group">
          {pools.rows.map(pool => <PoolRow key={pool.id} name={pool.name} selected={pool.selected} last={false} art={art} open={() => pools.select(pool.id)} />)}
          {pools.add && <PoolRow name={uiText("ui.bounty.newPool")} last art={art} open={pools.add} />}
        </div>}
        {info && !pools?.open && <div className="journal-group"><button type="button" className="journal-info" data-journal-info="" aria-pressed={info.open} onClick={() => {
          book.current?.querySelector<HTMLElement>(".detail-inline")?.blur();
          info.select();
        }}>
          {info.open && <i className="journal-highlight" />}
          <span className="journal-name">{label("board_info")}</span>
          <img className="journal-arrow" src={art("arrow_r")} alt="" />
        </button></div>}
        {!pools?.open && groups.filter(g => g.locked || g.rows.length || (props.board || addsQuests) && g.id !== "@pins").map(g => {
          const add = props.board ? props.board.add : addsQuests && !g.locked && g.id !== "@pins" ? props.addQuest : undefined;
          const chapterLines = Math.max(g.titleKey ? journalPreviewLines(primary(g.titleKey), JOURNAL_WRAP.chapter) : 1, journalPreviewLines(g.label, JOURNAL_WRAP.chapter));
          return <div className="journal-group" key={g.id}>
            <button data-journal-fold={g.id} data-lines={chapterLines} disabled={g.locked}
              aria-expanded={!g.locked && !folded.has(g.id)} onClick={() => fold(g.id)}
              style={{ height: ROW + (chapterLines - 1) * EXTRA }}>
              <img src={art(g.locked ? "state_locked" : folded.has(g.id) ? "fold_closed" : "fold_open")} alt="" />
              <span className="journal-name" style={{ WebkitLineClamp: chapterLines } as CSSProperties}><McText text={g.label} /></span>
            </button>
            {!folded.has(g.id) && g.rows.map((q, index) => {
              const secret = visibility(q) === "secret";
              const lines = Math.min(JOURNAL_MAX_LINES, Math.max(journalPreviewLines(secret ? "???" : primary(q.titleKey), JOURNAL_WRAP.quest),
                journalPreviewLines(secret ? "???" : text(q.titleKey), JOURNAL_WRAP.quest)));
              const last = index === g.rows.length - 1 && !add;
              const shown = secret ? "???" : text(q.titleKey);
              const nameLines = journalPreviewNameLines(shown, JOURNAL_WRAP.quest, lines);
              const highlight = journalHighlightWidth(nameLines, JOURNAL_WRAP.quest);
              return <button key={q.id} data-journal-quest={q.id} data-lines={lines} aria-pressed={q.id === quest?.id} disabled={secret}
                style={{ height: ROW + (lines - 1) * EXTRA }}
                onClick={() => open(q)}
                onContextMenu={event => { event.preventDefault(); props.contextQuest?.(q.id, event.clientX, event.clientY); }}>
                <img className="journal-tree" data-last={last || undefined} src={art(last ? "tree_l" : "tree_t")} alt="" />
                {!last && lines > 1 && <i className="journal-tree-more" style={{ height: (lines - 1) * EXTRA, backgroundImage: art("tree_v") ? `url("${art("tree_v")}")` : undefined }} />}
                <img className="journal-state" src={art("state_" + status(q))} alt="" />
                {quest && q.id === quest.id && nameLines.map((_, line) => <i key={line} className="journal-highlight" style={{
                  top: line ? ROW + (line - 1) * EXTRA : 0,
                  height: line ? EXTRA : ROW,
                  width: highlight,
                }} />)}
                <span className="journal-name" style={{ WebkitLineClamp: lines } as CSSProperties}>
                  {nameLines.map((line, index) => <span key={index}><McText text={line} /></span>)}
                </span>
                <img className="journal-arrow" src={art("arrow_r")} alt="" />
              </button>;
            })}
            {add && !folded.has(g.id) && <button type="button" data-journal-add={g.id} style={{ height: ROW }} onClick={() => add(g.id)}>
              <img className="journal-tree" data-last="" src={art("tree_l")} alt="" />
              <img className="journal-state" src={publicUrl("skin/ui/journal_state_add.png")} alt="" />
              <span className="journal-name">{props.board ? defaultText("bounty", siteLocale) : uiText("ui.newQuest")}</span>
            </button>}
          </div>;
        })}
      </div>
      <i className="journal-bottom-dots" />
      <div className="journal-filters">
        {/* Edit view has no progress to filter by, so the board's two buttons switch between bounties and pools. */}
        {pools ? [false, true].map(open => {
          const caption = uiText(open ? "ui.bounty.tabPools" : "ui.bounty.tabBounties");
          return <button type="button" key={String(open)} data-journal-tab={open ? "pools" : "bounties"} aria-pressed={pools.open === open}
            style={{ left: open ? "50%" : 0, width: 51 }} onClick={() => {
              book.current?.querySelector<HTMLElement>(".detail-inline")?.blur();
              if (pools.open !== open) pools.show(open);
            }}>
            <i className="journal-filter-ring" style={{ width: Math.min(51, textWidth(caption) + 8) }} />
            <span style={{ height: 10 }}>{caption}</span>
          </button>;
        }) : shownFilters.map((id, index) => {
          const key = id === "complete" ? "done" : id;
          const width = journalFilterWidth(key);
          return <button key={id} data-journal-filter={id} disabled={!!props.edit} aria-pressed={filter === id}
            style={{ left: index * 100 / shownFilters.length + "%", width: props.board ? 51 : undefined }}
            onClick={() => { setLinked(undefined); setFilter(id); }}>
            <i className="journal-filter-ring" style={{ width: journalFilterRing(key) }} />
            <span style={{ width, height: 10 }}>{label(id)}</span>
          </button>;
        })}
      </div>
    </div>
    <div className="journal-paper">
      {pools?.open ? pools.page : info?.open ? info.page : props.edit ? <DetailEditor key={questKey(props.edit.quest.id)} quest={props.edit.quest} target={props.edit.target} phone={props.edit.phone} coveredByModal={false} onClose={props.close}
        journal={fields => <JournalDetail {...props} quest={props.edit!.quest} label={label} activePin={false} ask={ask} fields={fields} />} /> :
      quest && <JournalDetail key={questKey(quest.id)} {...props} quest={quest} label={label} openQuest={jump} showRelated={related?.length ? showRelated : undefined}
        openFlow={props.flowPages?.length ? () => setFlow({ chapterId: placeOf(quest).chapterId, pageId: placeOf(quest).pageId }) : undefined}
        activePin={pinIds.has(quest.id)} ask={ask} />}
    </div>
    <img className="journal-clip" src={art("clip")} alt="" />
    <button className="journal-close" aria-label={text("tzgq.ui.close")} onClick={props.close} />
    {confirm && <div className="journal-dialog-shield" data-journal-dialog="">
        <div className="journal-dialog journal-confirm" style={{ height: 16 + 8 + journalLines(text(confirm.prompt), 160).split("\n").length * 10 + 8 + 16 + 8 }}>
        <p>{text(confirm.prompt)}</p>
        <div className="journal-dialog-buttons">
          <button className="journal-action" onClick={() => setConfirm(undefined)}>{text("tzgq.ui.back")}</button>
          <button className="journal-action" data-journal-confirm="" onClick={() => { props.checkOrClaim(confirm.quest); setConfirm(undefined); }}>{text("tzgq.ui.confirm")}</button>
        </div>
      </div>
    </div>}
  </div>{dialog}</>;
}

/**
 * With a display scale such as 125% or 150%, the browser rounds every picture to whole screen pixels before
 * the book is enlarged, so equal pictures end up with different sizes. Laying the book out at one screen
 * pixel per unit keeps every edge whole; the scale brings it back to its size.
 */
function wholePixels(ratio: number): CSSProperties {
  return Number.isInteger(ratio) ? {} : { zoom: 1 / ratio, transform: `scale(${ratio})` };
}

function PoolRow({ name, selected, last, art, open }: { name: string; selected?: boolean; last: boolean; art: (id: string) => string | undefined; open: () => void }) {
  const lines = journalPreviewNameLines(name, JOURNAL_WRAP.quest, JOURNAL_MAX_LINES);
  const more = lines.length > 1 && !last;
  return <button type="button" data-journal-quest="" data-journal-pool={last ? "add" : ""} aria-pressed={selected ?? false} style={{ height: ROW + (lines.length - 1) * EXTRA }} onClick={open}>
    <img className="journal-tree" data-last={last || undefined} src={art(last ? "tree_l" : "tree_t")} alt="" />
    {more && <i className="journal-tree-more" style={{ height: (lines.length - 1) * EXTRA, backgroundImage: `url("${art("tree_v")}")` }} />}
    <img className="journal-state" src={last ? publicUrl("skin/ui/journal_state_add.png") : art("state_active")} alt="" />
    {selected && lines.map((_, line) => <i key={line} className="journal-highlight" style={{
      top: line ? ROW + (line - 1) * EXTRA : 0, height: line ? EXTRA : ROW, width: journalHighlightWidth(lines, JOURNAL_WRAP.quest),
    }} />)}
    <span className="journal-name">{lines.map((line, index) => <span key={index}>{line}</span>)}</span>
    <img className="journal-arrow" src={art("arrow_r")} alt="" />
  </button>;
}

function JournalArt({ icon, id, sequence }: { icon?: string | null; id?: string; sequence?: readonly string[] }) {
  const src = useCarouselIcon(icon, id, sequence);
  return src ? <img alt="" src={src} /> : null;
}

function JournalStamp({ text, color }: { text: string; color: string }) {
  const width = textWidth(stripFormatting(text));
  return <span className="journal-stamp" style={{ color }}>
    <i style={{ width: width + 8, height: STAMP_TEXT_HEIGHT + 6 }} />
    <b style={{ width, height: STAMP_TEXT_HEIGHT }}>{text}</b>
  </span>;
}

/** Read the exported, localized option of this reward (including custom names). */
export function journalRewardLines(reward: Quest["rewards"][number], key: string, text: Props["text"]) {
  const extra = rewardTooltipExtra(reward, key);
  const rows = reward.type === "choice" ? reward.options.map((option, i) => {
    const value = text(key + ".option." + i);
    // All eight item templates mark the name with §e, regardless of word order.
    const item = option.type === "item" && !option.textKey && /§e(.+)§r/.exec(value);
    return item ? `- ${option.count} × §e${item[1]}§r` : "- " + value;
  }) : (extra.lines ?? []).map(line => text(line.text));
  return [stripFormatting(text(key)), ...rows];
}

function JournalTip({ lines, hint, children }: { lines: string[]; hint?: string; children: ReactNode }) {
  const [host, setHost] = useState<HTMLSpanElement | null>(null);
  const book = host?.closest<HTMLElement>(".journal-book");
  const tip = useRef<HTMLSpanElement>(null);
  const wrapped = book ? lines.flatMap(line => wrapTooltipText(line, TOOLTIP_MAX_WIDTH).split("\n")) : [];
  const hintLines = book && hint ? wrapTooltipText(hint, TOOLTIP_MAX_WIDTH).split("\n") : [];
  useLayoutEffect(() => {
    const element = tip.current;
    if (!element || !book || !host) return;
    const place = () => {
      const frame = book.getBoundingClientRect();
      const rect = host.getBoundingClientRect();
      const scale = frame.width / book.offsetWidth;
      if (!scale) return;
      const x = (rect.left - frame.left) / scale;
      const y = (rect.top - frame.top) / scale;
      const rows = [...wrapped, ...hintLines];
      const { offsetX, offsetY, flipLeft } = tooltipBounds(x, y, rows,
        { minX: 0, minY: 0, maxX: book.offsetWidth, maxY: book.offsetHeight }, host.offsetWidth, host.offsetHeight, rows.length - 1);
      element.style.left = Math.max(0, x + offsetX - (flipLeft ? element.offsetWidth : 0)) + "px";
      element.style.top = Math.max(0, Math.min(y + offsetY, book.offsetHeight - element.offsetHeight)) + "px";
    };
    place();
    book.addEventListener("scroll", place, true);
    return () => book.removeEventListener("scroll", place, true);
  }, [book, host, wrapped, hintLines]);
  return <span className="journal-tip-host" onMouseEnter={e => setHost(e.currentTarget)} onMouseLeave={() => setHost(null)}
    onFocus={e => { if (e.target.matches(":focus-visible")) setHost(e.currentTarget); }} onBlur={() => setHost(null)}>
    {children}
    {book && !book.hasAttribute("data-editing") && createPortal(<span ref={tip} className="preview-tooltip journal-tip" role="tooltip"
      style={{ borderImageSource: `url("${publicUrl("skin/ui/purpleBorder.png")}")` }}>
      {wrapped.map((line, index) => <span key={index}><McText text={line} /></span>)}
      {hintLines.map((line, index) => <span key={"h" + index} className="journal-tip-hint"><McText text={line} /></span>)}
    </span>, book)}
  </span>;
}

function JournalDetail({ campaign, text, details, icon, conditionIcon, questFrames, status, quest, label, showRelated, openFlow, activePin, togglePin, checkOrClaim, textures, ask, openReward, fields, claimed: isClaimed, board, route, section, openQuest }:
  Props & { fields?: JournalFields; openFlow?: () => void; showRelated?: () => void; openQuest?: (quest: Quest) => void; quest: Quest; label: (id: string) => string; activePin: boolean; ask: (quest: Quest, prompt: string) => void }) {
  const state = status(quest);
  const done = state === "claimable" || state === "complete";
  const detailId = [quest.id, ...formerIds(quest.id)].flatMap(id => details.find(entry => entry.quest.id === id) ?? [])[0]?.id;
  const entryName = (key: string) => stripFormatting(text("tzgq.detail." + detailId + "." + key));
  const routeState = route?.(quest);
  const routeKey = routeState === "closed" ? "tzgq.ui.route_closed" : `tzgq.detail.${detailId}.route`;
  // A group made a moment ago has no generated text yet.
  const routeText = routeState && text(routeKey) !== routeKey ? text(routeKey) : "";
  const image = (path: string) => textures.get(path)?.url ?? vanillaTextureUrl(path);
  const pin = activePin ? "unpin" : "pin";
  const chapter = campaign.chapters.find(c => c.id === quest.chapterId);
  const addCondition = fields?.add("conditions");
  const batch = state === "claimable" && quest.rewards.filter((entry, i) =>
    entry.type !== "choice" && !isClaimed?.(quest, i)).length >= 2;
  const finished = quest.conditions.filter(() => done).length;
  const related = board ? [] : section?.(quest) ?? [];
  return <div className="journal-detail" data-journal-detail={quest.id}>
    <div className="journal-heading">
      <div className="journal-icon"><JournalArt icon={icon(quest.icon)} id={quest.icon} sequence={questFrames(quest)} /></div>
      <div className="journal-heading-title"><span><McText text={text(quest.titleKey)} /></span>{fields?.title}</div>
      {board ? <JournalStamp text={text("tzgq.ui.bounty_offered")} color={stampColors.locked} /> : <JournalStamp text={label(state)} color={stampColors[state]} />}
      <span className="journal-subtitle" style={{ color: chapter && board?.ink(chapter.id) }}>{chapter && <McText text={text(chapter.titleKey)} />}</span>
    </div>
    <div className="journal-scroll">
      <div className="journal-description"><span><McText text={text(quest.descriptionKey)} /></span>{fields?.description}</div>
      {quest.recipes?.map((recipe, index) => {
        // Names come from the generated texts, like the conditions below.
        const line = (part: string) => { const key = `tzgq.detail.${detailId}.recipe.${index}.${part}`; const value = text(key); return value === key ? "" : value; };
        return <div key={recipe.id} className="journal-recipe" data-journal-recipe={index}>
          <p><McText text={line("title")} /></p>
          <RecipeCanvas recipe={recipe} />
          <p className="journal-recipe-materials"><McText text={line("materials")} /></p>
          {fields?.recipe(index)}
        </div>;
      })}
      {allStructures(quest).map((part, index) => {
        const line = (name: string) => { const key = `tzgq.detail.${detailId}.structure.${index}.${name}`; const value = text(key); return value === key ? "" : value; };
        const room = structureRoom(part, "journal"), { width, height } = structureView(part, room);
        return <div key={index} className="journal-recipe" data-journal-structure={index}>
          {part.titleKey && <p><McText text={line("title")} /></p>}
          <div className="recipe-picture" style={{ width, height }}><StructureArt part={part} room={room} /></div>
          <p className="journal-recipe-materials"><McText text={line("blocks")} /></p>
          {fields?.structure(index)}
        </div>;
      })}
      {!!related.length && <div className="journal-related" data-journal-related="">
        {related.map((row, index) => {
          if (row.kind === "heading") return <b key={index}>{text(row.key)}</b>;
          const target = row.kind === "quest" ? row.quest : row.need;
          return <button key={index} type="button" disabled={!!fields || !target} data-journal-related-quest={target?.id} onClick={() => target && openQuest?.(target)}>
            <img alt="" src={image("textures/tzgq/journal/journal_state_" + (row.kind === "quest" ? row.state : "locked"))} />
            <span>{row.kind === "quest" ? <McText text={text(row.quest.titleKey)} /> : row.need ? <McText text={text(relatedNeedKey(campaign.id, row.need.id))} /> : "???"}</span>
          </button>;
        })}
        {fields?.related}
      </div>}
      {fields?.addRecipe}
      {board?.note(quest.id) && <div className="journal-bounty-note">{text(board.note(quest.id)!)}</div>}
      {routeText && <div className={routeState === "closed" ? "journal-bounty-note" : "journal-route-note"} data-journal-route={routeState}>{routeText}</div>}
      {showRelated && <button className="journal-action" onClick={showRelated}>{label("related")}</button>}
      <div className="journal-count">{label("tasks")}<i /><b>{finished}/{quest.conditions.length}</b></div>
      {quest.conditions.map((entry, index) => {
        const target = conditionIcon(entry);
        const action = entry.type === "checkmark" ? "verify" : entry.type === "collect" && entry.consume ? "submit" : "auto";
        const count = "count" in entry && slotCount(entry.count);
        return <div key={index} className="journal-condition">
          <JournalTip lines={[entryName("condition." + index)]}>
            <div className="journal-slot" data-done={done}><JournalArt {...target} icon={target.icon || image(conditionArt(entry))} />{count && !done && <span>{count}</span>}</div>
          </JournalTip>
          <div className="journal-condition-name">{entryName("condition." + index)}</div>
          <div className="journal-progress" data-done={done}>
            {done ? label("done") : <>
              <span>{conditionProgressText(entry, done)}</span>
              <i style={{ "--fill": "0px" } as CSSProperties} />
            </>}
          </div>
          {fields?.entry("conditions", index)}
          {!done && state === "active" && <button className="journal-action" disabled={action === "auto"}
            onClick={() => action === "submit" ? ask(quest, "tzgq.ui.consume_prompt") : checkOrClaim(quest)}>{label(action)}</button>}
        </div>;
      })}
      {addCondition && <div className="journal-condition">{addCondition}</div>}
      <div className="journal-count">{label("rewards")}<i /><b>{quest.rewards.length}</b></div>
      <div className="journal-rewards">
        {quest.rewards.map((reward, i) => {
          const src = (reward.type === "item" ? icon(reward.itemId) : "icon" in reward && reward.icon && icon(reward.icon)) || image(rewardArt(reward));
          const count = slotCount(rewardCountText(reward));
          const claimed = state === "complete" || !!isClaimed?.(quest, i);
          const claimable = !claimed && state === "claimable";
          const hint = reward.type === "choice" ? "choose" : lotteryAnimated(reward) ? "lottery" : "claim";
          const lines = journalRewardLines(reward, "tzgq.detail." + detailId + ".reward." + i, text);
          return <JournalTip key={i} lines={lines} hint={claimable ? text("tzgq.ui.detail_click_" + hint) : undefined}>
            <button className="journal-slot" disabled={!!fields} data-done={claimed} data-claimable={claimable}
              onClick={() => {
                if (fields) return;
                // Match chestDetail.detailSlots: animated pools can be inspected even before claiming.
                if (lotteryAnimated(reward) || (claimable && reward.type === "choice")) openReward?.(quest.id, i);
                else if (claimable) ask(quest, "tzgq.ui.claim_prompt");
              }}>
              <JournalArt icon={src} id={reward.type === "item" ? reward.itemId : undefined} />
              {count && !claimable && !claimed && <span>{count}</span>}
            </button>
            {fields?.entry("rewards", i)}
          </JournalTip>;
        })}
        {fields?.add("rewards")}
      </div>
      {board && <div className="journal-settings">{board.settings}</div>}
    </div>
    {!fields && <div className="journal-buttons">
      {(state === "active" || state === "claimable") &&
        <button className="journal-pin journal-action" aria-pressed={activePin} onClick={() => togglePin(quest)}>
          <img src={image(prefix + "icon_" + pin)} alt="" />{text("tzgq.ui." + pin)}
        </button>}
      {/* Pages with a flowchart show its entry where "Check now" would be (chest.js swaps slot 1). */}
      {openFlow && state !== "claimable" && <button className="journal-flow-open journal-action" onClick={openFlow}>{label("flowchart")}</button>}
      {!openFlow && state === "active" && <button className="journal-inspect journal-action" onClick={() => checkOrClaim(quest)}>{text("tzgq.ui.journal_inspect")}</button>}
      {state === "claimable" && <button className={`journal-claim journal-action${batch ? " journal-claim-all" : ""}`}
        onClick={() => ask(quest, batch ? "tzgq.ui.claim_all_quest_prompt" : "tzgq.ui.claim_prompt")}>
        {text(batch ? "tzgq.ui.journal_claim_all" : "tzgq.ui.claim")}
      </button>}
    </div>}
  </div>;
}
