import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { QuestState } from "../export/contract";
import { conditionArt, rewardArt, rewardCountText } from "../export/detailUi";
import {
  journalColor, journalLines, JOURNAL_BOOK, JOURNAL_CLIP, JOURNAL_CORNER, JOURNAL_LEFT_CONTENT,
  JOURNAL_MAX_LINES, JOURNAL_RIBBON, JOURNAL_RIBBONS, JOURNAL_RIGHT_CONTENT,
  JOURNAL_RIGHT_PAGE, JOURNAL_WRAP, stampColors, slotCount,
} from "../export/journal";
import { textWidth, TOOLTIP_MAX_WIDTH, wrapTooltipText } from "../export/tooltipText";
import { lotteryAnimated, lotteryDistance, lotteryFrame, LOTTERY_SPIN_TICKS, type LotteryPhase } from "../export/lottery";
import { rewardTooltipExtra } from "../export/detailUi";
import { publicUrl } from "../publicUrl";
import { registered } from "../i18n/registry";
import { conditionIconItem } from "../schema/conditionArt";
import type { Campaign, Chapter, Quest, QuestVisibility } from "../schema/quest";
import { journalLang } from "../skin/journalLang";
import { vanillaTextureUrl } from "../skin/itemArt";
import { useEditor } from "../store/editorStore";
import { conditionProgressText } from "./EntryVisuals";
import { McText, stripFormatting } from "./mcText";
import { resolveProjectText } from "../schema/projectText";
import type { Texture } from "./UiTexture";
import "./journalPreview.css";

type Props = {
  campaign: Campaign;
  campaigns?: Campaign[];
  openCampaign?: (id: string) => void;
  lotteryArt?: Record<string, string[]>;
  related: Record<string, string[]>;
  details: { id: string; quest: Quest }[];
  textures: ReadonlyMap<string, Texture>;
  text: (key: string) => string;
  icon: (id: string) => string | null | undefined;
  visibility: (quest: Quest) => QuestVisibility;
  status: (quest: Quest) => QuestState;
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

/** Visible list lines, clipped to the main-language line count. */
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
  const [linked, setLinked] = useState<Set<string>>();
  const [scope, setScope] = useState<string>();
  const [filter, setFilter] = useState<typeof filters[number]>("all");
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const selection = useEditor(state => state.selection);
  const [selected, setSelected] = useState<string | undefined>(() => selection?.kind === "quest" ? selection.id : undefined);
  const [confirm, setConfirm] = useState<{ quest: Quest; prompt: string }>();
  const [seriesOpen, setSeriesOpen] = useState(false);
  const campaigns = props.campaigns ?? [campaign];
  const book = useRef<HTMLDivElement>(null);
  const chapters = [...campaign.chapters].sort((a, b) => a.order - b.order);
  const scoped = chapters.find(c => scope === c.id && unlocked(c));
  const matches = (quest: Quest) => {
    const state = status(quest);
    return (!linked || linked.has(quest.id)) && (!scoped || quest.chapterId === scoped.id) && visibility(quest) !== "hidden" &&
      (filter === "all" || state === filter || (filter === "active" && state === "claimable"));
  };
  const pinIds = new Set(pinned.map(q => q.id));
  const groups = [{ id: "@pins", locked: false, label: text("tzgq.ui.pinned"), titleKey: "", rows: pinned.filter(matches) }];
  const pageTasks = new Map<string, Quest[]>();
  for (const quest of campaign.quests) {
    if (pinIds.has(quest.id) || !matches(quest)) continue;
    const key = quest.chapterId + "/" + quest.pageId;
    if (!pageTasks.has(key)) pageTasks.set(key, []);
    pageTasks.get(key)!.push(quest);
  }
  for (const chapter of chapters) {
    const locked = !unlocked(chapter);
    if ((scoped && chapter !== scoped) || (locked && (linked || chapter.hiddenUntilUnlocked))) continue;
    const rows = locked ? [] : chapter.pages.flatMap(p => pageTasks.get(chapter.id + "/" + p.id) ?? []);
    groups.push({ id: chapter.id, label: text(chapter.titleKey), titleKey: chapter.titleKey, locked, rows });
  }
  const visible = groups.flatMap(g => folded.has(g.id) ? [] : g.rows).filter(q => visibility(q) === "visible");
  const quest = visible.find(q => q.id === selected) ?? visible[0];
  useEffect(() => {
    if (selection?.kind === "quest") setSelected(selection.id);
  }, [selection]);
  useEffect(() => {
    if (!quest) return;
    book.current?.querySelector(`[data-journal-quest="${CSS.escape(quest.id)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [quest?.id]);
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
  const label = (id: string) => text("tzgq.ui.journal_" + (id === "complete" ? "done" : id));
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
  return <div className="journal-book" ref={book} style={sprites as CSSProperties}>
    {chapters.slice(0, JOURNAL_RIBBONS).map((chapter, i) => {
      const enabled = unlocked(chapter);
      if (!enabled && chapter.hiddenUntilUnlocked) return null;
      const active = scoped === chapter;
      return <button key={chapter.id} className="journal-ribbon" data-journal-ribbon={chapter.id}
        aria-pressed={active} disabled={!enabled} title={text(chapter.titleKey)} aria-label={text(chapter.titleKey)}
        style={{ top: `calc(var(--journal-ribbon-top) + ${i} * var(--journal-ribbon-pitch))`, backgroundColor: journalColor(i, chapter.color) }}
        onClick={() => { setLinked(undefined); setScope(active ? undefined : chapter.id); if (folded.has(chapter.id)) fold(chapter.id); }} />;
    })}
    <div className="journal-list">
      {campaigns.length > 1 && !linked && !scoped
        ? <button type="button" className="journal-series" data-journal-series="" onClick={() => setSeriesOpen(true)}>
          <McText text={label("all_quests")} />
        </button>
        : <strong><McText text={linked ? label("related") : scoped ? text(scoped.titleKey) : label("all_quests")} /></strong>}
      <i className="journal-top-dots" />
      <div className="journal-scroll">
        {groups.filter(g => g.locked || g.rows.length).map(g => {
          const chapterLines = g.titleKey ? journalPreviewLines(primary(g.titleKey), JOURNAL_WRAP.chapter) : 1;
          return <div className="journal-group" key={g.id}>
            <button data-journal-fold={g.id} data-lines={chapterLines} disabled={g.locked}
              aria-expanded={!g.locked && !folded.has(g.id)} onClick={() => fold(g.id)}
              style={{ height: ROW + (chapterLines - 1) * EXTRA }}>
              <img src={art(g.locked ? "state_locked" : folded.has(g.id) ? "fold_closed" : "fold_open")} alt="" />
              <span className="journal-name" style={{ WebkitLineClamp: chapterLines } as CSSProperties}><McText text={g.label} /></span>
            </button>
            {!folded.has(g.id) && g.rows.map((q, index) => {
              const secret = visibility(q) === "secret";
              const lines = Math.min(JOURNAL_MAX_LINES, journalPreviewLines(secret ? "???" : primary(q.titleKey), JOURNAL_WRAP.quest));
              const last = index === g.rows.length - 1;
              const shown = secret ? "???" : text(q.titleKey);
              const nameLines = journalPreviewNameLines(shown, JOURNAL_WRAP.quest, lines);
              const highlight = journalHighlightWidth(nameLines, JOURNAL_WRAP.quest);
              return <button key={q.id} data-journal-quest={q.id} data-lines={lines} aria-pressed={q === quest} disabled={secret}
                style={{ height: ROW + (lines - 1) * EXTRA }}
                onClick={() => setSelected(q.id)}
                onContextMenu={event => { event.preventDefault(); props.contextQuest?.(q.id, event.clientX, event.clientY); }}>
                <img className="journal-tree" data-last={last || undefined} src={art(last ? "tree_l" : "tree_t")} alt="" />
                {!last && lines > 1 && <i className="journal-tree-more" style={{ height: (lines - 1) * EXTRA, backgroundImage: art("tree_v") ? `url("${art("tree_v")}")` : undefined }} />}
                <img className="journal-state" src={art("state_" + status(q))} alt="" />
                {q === quest && nameLines.map((_, line) => <i key={line} className="journal-highlight" style={{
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
          </div>;
        })}
      </div>
      <i className="journal-bottom-dots" />
      <div className="journal-filters">
        {filters.map((id, index) => {
          const key = id === "complete" ? "done" : id;
          const width = journalFilterWidth(key);
          return <button key={id} data-journal-filter={id} aria-pressed={filter === id}
            style={{ left: index * 100 / 3 + "%" }}
            onClick={() => { setLinked(undefined); setFilter(id); }}>
            <i className="journal-filter-ring" style={{ width: journalFilterRing(key) }} />
            <span style={{ width, height: 10 }}>{label(id)}</span>
          </button>;
        })}
      </div>
    </div>
    <div className="journal-paper">
      {quest && <JournalDetail key={quest.id} {...props} quest={quest} label={label} showRelated={related?.length ? showRelated : undefined}
        activePin={pinIds.has(quest.id)} ask={ask} />}
    </div>
    <img className="journal-clip" src={art("clip")} alt="" />
    <button className="journal-close" aria-label={text("tzgq.ui.close")} onClick={props.close} />
    {confirm && <div className="journal-dialog-shield" data-journal-dialog="">
      <div className="journal-dialog">
        <p>{text(confirm.prompt)}</p>
        <div className="journal-dialog-buttons">
          <button className="journal-action" onClick={() => setConfirm(undefined)}>{text("tzgq.ui.back")}</button>
          <button className="journal-action" data-journal-confirm="" onClick={() => { props.checkOrClaim(confirm.quest); setConfirm(undefined); }}>{text("tzgq.ui.confirm")}</button>
        </div>
      </div>
    </div>}
    {seriesOpen && <div className="journal-dialog-shield" data-journal-series-dialog="">
      <div className="journal-dialog">
        <p>{text("tzgq.ui.switch_campaign")}</p>
        <div className="journal-series-list">
          {campaigns.map(entry => <button key={entry.id} type="button" className="journal-series-option" data-journal-campaign={entry.id}
            onClick={() => { props.openCampaign?.(entry.id); setSeriesOpen(false); }}>
            <McText text={text(entry.titleKey)} />
            {entry.id === campaign.id && <span className="journal-series-current">{"<"}</span>}
          </button>)}
        </div>
        <div className="journal-dialog-buttons">
          <button className="journal-action" onClick={() => setSeriesOpen(false)}>{text("tzgq.ui.back")}</button>
        </div>
      </div>
    </div>}
  </div>;
}

function JournalStamp({ text, color }: { text: string; color: string }) {
  const width = textWidth(stripFormatting(text));
  return <span className="journal-stamp" style={{ color }}>
    <i style={{ width: width + 8, height: STAMP_TEXT_HEIGHT + 6 }} />
    <b style={{ width, height: STAMP_TEXT_HEIGHT }}>{text}</b>
  </span>;
}

function JournalTip({ lines, children }: { lines: string[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrapped = lines.flatMap(line => wrapTooltipText(line, TOOLTIP_MAX_WIDTH).split("\n"));
  return <span className="journal-tip-host" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>
    {children}
    {open && wrapped.length > 0 && <span className="preview-tooltip journal-tip" role="tooltip"
      style={{ borderImageSource: `url("${publicUrl("skin/ui/purpleBorder.png")}")` }}>
      {wrapped.map((line, index) => <span key={index}><McText text={line} /></span>)}
    </span>}
  </span>;
}

function JournalDetail({ campaign, text, details, icon, status, quest, label, showRelated, activePin, togglePin, checkOrClaim, textures, ask, lotteryArt }:
  Props & { showRelated?: () => void; quest: Quest; label: (id: string) => string; activePin: boolean; ask: (quest: Quest, prompt: string) => void }) {
  const state = status(quest);
  const done = state === "claimable" || state === "complete";
  const detailId = details.find(entry => entry.quest.id === quest.id)?.id;
  const entryName = (key: string) => stripFormatting(text("tzgq.detail." + detailId + "." + key));
  const image = (path: string) => textures.get(path)?.url ?? vanillaTextureUrl(path);
  const pin = activePin ? "unpin" : "pin";
  const chapter = campaign.chapters.find(c => c.id === quest.chapterId);
  const finished = quest.conditions.filter(() => done).length;
  const [lottery, setLottery] = useState<{ reward: number; phase: LotteryPhase; position: number; sub: number; pick: number; started: number }>();
  const [choice, setChoice] = useState<number>();
  useEffect(() => {
    if (lottery?.phase !== "spin") return;
    const timer = window.setTimeout(() => setLottery(current => {
      if (current?.phase !== "spin") return current;
      const elapsed = Math.floor((performance.now() - current.started) / 50);
      const reward = quest.rewards[current.reward];
      const size = reward?.type === "random" ? reward.pool.length : 1;
      if (elapsed >= LOTTERY_SPIN_TICKS) return { ...current, phase: "done", position: current.pick, sub: 0 };
      const frame = lotteryFrame(elapsed, lotteryDistance(current.pick, size), size);
      return { ...current, position: frame.position, sub: frame.sub };
    }), 50);
    return () => window.clearTimeout(timer);
  }, [lottery, quest.rewards]);
  return <div className="journal-detail" data-journal-detail={quest.id}>
    <div className="journal-heading">
      <div className="journal-icon"><img alt="" src={icon(quest.icon) ?? undefined} /></div>
      <div className="journal-heading-title"><McText text={text(quest.titleKey)} /></div>
      <JournalStamp text={label(state)} color={stampColors[state]} />
      <span className="journal-subtitle">{chapter && <McText text={text(chapter.titleKey)} />}</span>
    </div>
    <div className="journal-scroll">
      <div className="journal-description"><McText text={text(quest.descriptionKey)} /></div>
      {showRelated && <button className="journal-action" onClick={showRelated}>{label("related")}</button>}
      <div className="journal-count">{label("tasks")}<i /><b>{finished}/{quest.conditions.length}</b></div>
      {quest.conditions.map((entry, index) => {
        const item = conditionIconItem(entry);
        const src = (item && icon(item)) || image(conditionArt(entry));
        const action = entry.type === "checkmark" ? "verify" : entry.type === "collect" && entry.consume ? "submit" : "auto";
        const count = "count" in entry && slotCount(entry.count);
        return <div key={index} className="journal-condition">
          <JournalTip lines={[entryName("condition." + index)]}>
            <div className="journal-slot" data-done={done}>{src && <img alt="" src={src} />}{count && !done && <span>{count}</span>}</div>
          </JournalTip>
          <div className="journal-condition-name">{entryName("condition." + index)}</div>
          <div className="journal-progress" data-done={done}>
            {done ? label("done") : <>
              <span>{conditionProgressText(entry, done)}</span>
              <i style={{ "--fill": "0px" } as CSSProperties} />
            </>}
          </div>
          {!done && state === "active" && <button className="journal-action" disabled={action === "auto"}
            onClick={() => action === "submit" ? ask(quest, "tzgq.ui.consume_prompt") : checkOrClaim(quest)}>{label(action)}</button>}
        </div>;
      })}
      <div className="journal-count">{label("rewards")}<i /><b>{quest.rewards.length}</b></div>
      <div className="journal-rewards">
        {quest.rewards.map((reward, i) => {
          const src = (reward.type === "item" ? icon(reward.itemId) : "icon" in reward && reward.icon && icon(reward.icon)) || image(rewardArt(reward));
          const count = slotCount(rewardCountText(reward));
          const claimed = state === "complete";
          const claimable = state === "claimable";
          const hint = reward.type === "choice" ? "choose" : lotteryAnimated(reward) ? "lottery" : "claim";
          const extra = rewardTooltipExtra(reward, "tzgq.detail." + detailId + ".reward." + i);
          const lines = [entryName("reward." + i), ...(extra?.lines ?? []).map(line => text(line.text)), ...(claimable ? [text("tzgq.ui.detail_click_" + hint)] : [])];
          return <JournalTip key={i} lines={lines}>
            <button className="journal-slot" data-done={claimed} data-claimable={claimable}
              onClick={() => {
                if (reward.type === "choice") setChoice(i);
                else if (reward.type === "random" && lotteryAnimated(reward)) setLottery({ reward: i, phase: "idle", position: 0, sub: 0, pick: 0, started: 0 });
                else if (claimable) ask(quest, "tzgq.ui.claim_prompt");
              }}>
              {src && <img src={src} alt="" />}
              {count && !claimable && !claimed && <span>{count}</span>}
            </button>
          </JournalTip>;
        })}
      </div>
    </div>
    <div className="journal-buttons">
      {(state === "active" || state === "claimable") &&
        <button className="journal-pin journal-action" aria-pressed={activePin} onClick={() => togglePin(quest)}>
          <img src={image(prefix + "icon_" + pin)} alt="" />{text("tzgq.ui." + pin)}
        </button>}
      {state === "active" && <button className="journal-inspect journal-action" onClick={() => checkOrClaim(quest)}>{text("tzgq.ui.inspect")}</button>}
      {state === "claimable" && <button className="journal-claim journal-action" onClick={() => ask(quest, "tzgq.ui.claim_prompt")}>{text("tzgq.ui.claim")}</button>}
      {state === "claimable" && quest.rewards.length > 1 && <button className="journal-claim-all journal-action" onClick={() => ask(quest, "tzgq.ui.claim_all_quest_prompt")}>{text("tzgq.ui.claim_all_quest")}</button>}
    </div>
    {lottery && quest.rewards[lottery.reward]?.type === "random" && <div className="journal-dialog-shield" data-journal-lottery="">
      <div className="journal-dialog">
        <p>{text("tzgq.ui.lottery_spin")}</p>
        <div className="journal-lottery-reel">
          {(() => {
            const reward = quest.rewards[lottery.reward];
            if (reward.type !== "random") return null;
            const entry = reward.pool[lottery.position]?.reward;
            const art = lotteryArt?.[`${campaign.id}/${quest.id}/${reward.id}`]?.[lottery.position];
            const src = (art && /^(https?:|blob:|data:|\/)/.test(art) ? art : undefined)
              || (entry && "itemId" in entry ? icon(entry.itemId) : undefined);
            return src ? <img alt="" src={src} width={16} height={16} /> : <span>{entry?.type}</span>;
          })()}
        </div>
        <div className="journal-dialog-buttons">
          {lottery.phase === "idle" && <button className="journal-action" data-journal-lottery-spin="" onClick={() => setLottery(current => {
              if (!current) return current;
              const reward = quest.rewards[current.reward];
              const size = reward?.type === "random" ? reward.pool.length : 1;
              return { ...current, phase: "spin", pick: Math.floor(Math.random() * size), started: performance.now() };
            })}>{text("tzgq.ui.lottery_spin")}</button>}
          {lottery.phase === "spin" && <button className="journal-action" data-journal-lottery-skip="" onClick={() => setLottery(current => current && { ...current, phase: "done", position: current.pick, sub: 0 })}>{text("tzgq.ui.lottery_skip")}</button>}
          {lottery.phase === "done" && <button className="journal-action" data-journal-lottery-ok="" onClick={() => setLottery(undefined)}>{text("tzgq.ui.lottery_ok")}</button>}
          <button className="journal-action" onClick={() => setLottery(undefined)}>{text("tzgq.ui.back")}</button>
        </div>
      </div>
    </div>}
    {choice !== undefined && quest.rewards[choice]?.type === "choice" && <div className="journal-dialog-shield" data-journal-choice="">
      <div className="journal-dialog">
        <p>{text("tzgq.ui.detail_click_choose")}</p>
        <div className="journal-series-list">
          {quest.rewards[choice].options.map((option, index) => <button key={index} type="button" className="journal-series-option"
            onClick={() => { if (state === "claimable") ask(quest, "tzgq.ui.claim_prompt"); setChoice(undefined); }}>
            <McText text={option.textKey ? text(option.textKey) : text("tzgq.detail." + detailId + ".reward." + choice + ".option." + index)} />
          </button>)}
        </div>
        <div className="journal-dialog-buttons">
          <button className="journal-action" onClick={() => setChoice(undefined)}>{text("tzgq.ui.back")}</button>
        </div>
      </div>
    </div>}
  </div>;
}
