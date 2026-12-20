import { useState, type CSSProperties } from "react";
import type { QuestState } from "../export/contract";
import { conditionArt, rewardArt, rewardCountText } from "../export/detailUi";
import { journalColor, JOURNAL_RIBBONS, stampColors, slotCount } from "../export/journal";
import { conditionIconItem } from "../schema/conditionArt";
import type { Campaign, Chapter, Quest, QuestVisibility } from "../schema/quest";
import { vanillaTextureUrl } from "../skin/itemArt";
import { conditionProgressText } from "./EntryVisuals";
import { McText, stripFormatting } from "./mcText";
import type { Texture } from "./UiTexture";
import "./journalPreview.css";

type Props = {
  campaign: Campaign;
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

// The browser supplies the vanilla paper and binding in CSS. The hand-drawn
// sprites and translated detail strings come from the generated resource pack.
export function JournalPreview(props: Props) {
  const { campaign, text, status, visibility, unlocked, pinned, textures } = props;
  const [linked, setLinked] = useState<Set<string>>();
  const [scope, setScope] = useState<string>();
  const [filter, setFilter] = useState<typeof filters[number]>("all");
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string>();
  const chapters = [...campaign.chapters].sort((a, b) => a.order - b.order);
  const scoped = chapters.find(c => scope === c.id && unlocked(c));
  const matches = (quest: Quest) => {
    const state = status(quest);
    return (!linked || linked.has(quest.id)) && (!scoped || quest.chapterId === scoped.id) && visibility(quest) !== "hidden" &&
      (filter === "all" || state === filter || (filter === "active" && state === "claimable"));
  };
  const pinIds = new Set(pinned.map(q => q.id));
  const groups = [{ id: "@pins", locked: false, label: text("tzgq.ui.pinned"), rows: pinned.filter(matches) }];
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
    groups.push({ id: chapter.id, label: text(chapter.titleKey), locked, rows });
  }
  const visible = groups.flatMap(g => folded.has(g.id) ? [] : g.rows).filter(q => visibility(q) === "visible");
  const quest = visible.find(q => q.id === selected) ?? visible[0];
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
  const sprites: Record<string, string> = {};
  textures.forEach(({ url }, key) => {
    if (key.startsWith(prefix)) sprites["--j-" + key.slice(prefix.length)] = 'url("' + url + '")';
  });
  const fold = (id: string) => setFolded(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  return <div className="journal-book" style={sprites as CSSProperties}>
    {chapters.slice(0, JOURNAL_RIBBONS).map((chapter, i) => {
      const enabled = unlocked(chapter);
      if (!enabled && chapter.hiddenUntilUnlocked) return null;
      const active = scoped === chapter;
      return <button key={chapter.id} className="journal-ribbon" data-journal-ribbon={chapter.id}
        aria-pressed={active} disabled={!enabled} title={text(chapter.titleKey)} aria-label={text(chapter.titleKey)}
        style={{ top: 23 + 16 * i, backgroundColor: journalColor(i, chapter.color) }}
        onClick={() => { setLinked(undefined); setScope(active ? undefined : chapter.id); if (folded.has(chapter.id)) fold(chapter.id); }} />;
    })}
    <div className="journal-list">
      <strong><McText text={linked ? label("related") : scoped ? text(scoped.titleKey) : label("all_quests")} /></strong>
      <div className="journal-scroll">
        {groups.filter(g => g.locked || g.rows.length).map(g => <div className="journal-group" key={g.id}>
          <button data-journal-fold={g.id} disabled={g.locked} aria-expanded={!g.locked && !folded.has(g.id)} onClick={() => fold(g.id)}>
            <img src={art(g.locked ? "state_locked" : folded.has(g.id) ? "fold_closed" : "fold_open")} alt="" />
            <span><McText text={g.label} /></span>
          </button>
          {!folded.has(g.id) && g.rows.map(q => {
            const secret = visibility(q) === "secret";
            return <button key={q.id} data-journal-quest={q.id} aria-pressed={q === quest} disabled={secret}
              onClick={() => setSelected(q.id)}
              onContextMenu={event => { event.preventDefault(); props.contextQuest?.(q.id, event.clientX, event.clientY); }}>
              <img src={art("state_" + status(q))} alt="" />
              <span><McText text={secret ? "???" : text(q.titleKey)} /></span>
              {q === quest && <img src={art("arrow_r")} alt="" />}
            </button>;
          })}
        </div>)}
      </div>
      <div className="journal-filters">
        {filters.map(id => <button key={id} data-journal-filter={id} aria-pressed={filter === id}
          onClick={() => { setLinked(undefined); setFilter(id); }}><span>{label(id)}</span></button>)}
      </div>
    </div>
    <div className="journal-paper">
      {quest && <JournalDetail key={quest.id} {...props} quest={quest} label={label} showRelated={related?.length ? showRelated : undefined} activePin={pinIds.has(quest.id)} />}
    </div>
    <img className="journal-clip" src={art("clip")} alt="" />
    <button className="journal-close" aria-label={text("tzgq.ui.close")} onClick={props.close} />
  </div>;
}

function JournalDetail({ campaign, text, details, icon, status, quest, label, showRelated, activePin, togglePin, checkOrClaim, textures }:
  Props & { showRelated?: () => void; quest: Quest; label: (id: string) => string; activePin: boolean }) {
  const state = status(quest);
  const done = state === "claimable" || state === "complete";
  const detailId = details.find(entry => entry.quest.id === quest.id)?.id;
  const entryName = (key: string) => stripFormatting(text("tzgq.detail." + detailId + "." + key));
  const image = (path: string) => textures.get(path)?.url ?? vanillaTextureUrl(path);
  const pin = activePin ? "unpin" : "pin";
  const chapter = campaign.chapters.find(c => c.id === quest.chapterId);
  return <div className="journal-detail" data-journal-detail={quest.id}>
    <div className="journal-heading">
      <div className="journal-icon"><img alt="" src={icon(quest.icon) ?? undefined} /></div>
      <div className="journal-heading-title"><McText text={text(quest.titleKey)} /></div>
      <span className="journal-stamp" style={{ color: stampColors[state] }}>{label(state)}</span>
      <span className="journal-subtitle">{chapter && <McText text={text(chapter.titleKey)} />}</span>
    </div>
    <div className="journal-scroll">
      <div className="journal-description"><McText text={text(quest.descriptionKey)} /></div>
      {showRelated && <button className="journal-action" onClick={showRelated}>{label("related")}</button>}
      <div className="journal-count">{label("tasks")}<i />{done ? quest.conditions.length : 0}/{quest.conditions.length}</div>
      {quest.conditions.map((entry, index) => {
        const item = conditionIconItem(entry);
        const src = (item && icon(item)) || image(conditionArt(entry));
        const action = entry.type === "checkmark" ? "verify" : entry.type === "collect" && entry.consume ? "submit" : "auto";
        return <div key={index} className="journal-condition">
          <div className="journal-slot" data-done={done}>{src && <img alt="" src={src} />}{"count" in entry && <span>{slotCount(entry.count)}</span>}</div>
          <div>{entryName("condition." + index)}
            <div className="journal-progress" data-done={done}>
              {done && !("count" in entry) && entry.type !== "scoreboard" ? label("done") :
                <>{conditionProgressText(entry, done)}<i style={{ "--fill": done ? "60px" : "0px" } as CSSProperties} /></>}
            </div>
          </div>
          <button className="journal-action" disabled={state !== "active" || action === "auto"} onClick={() => checkOrClaim(quest)}>{label(action)}</button>
        </div>;
      })}
      <div className="journal-count">{label("rewards")}<i />{quest.rewards.length}</div>
      <div className="journal-rewards">
        {quest.rewards.map((reward, i) => {
          const src = (reward.type === "item" ? icon(reward.itemId) : "icon" in reward && reward.icon && icon(reward.icon)) || image(rewardArt(reward));
          return <button key={i} className="journal-slot" data-done={state === "complete"} title={entryName("reward." + i)}
            disabled={state !== "claimable"} onClick={() => checkOrClaim(quest)}>
            {src && <img src={src} alt="" />}<span>{slotCount(rewardCountText(reward))}</span>
          </button>;
        })}
      </div>
    </div>
    <div className="journal-buttons">
      {(state === "active" || state === "claimable") &&
        <button className="journal-pin journal-action" aria-pressed={activePin} onClick={() => togglePin(quest)}>
          <img src={image(prefix + "icon_" + pin)} alt="" />{text("tzgq.ui." + pin)}
        </button>}
      {state === "active" && <button className="journal-inspect journal-action" onClick={() => checkOrClaim(quest)}>{text("tzgq.ui.inspect")}</button>}
      {state === "claimable" && <button className="journal-claim journal-action" onClick={() => checkOrClaim(quest)}>{text("tzgq.ui.claim")}</button>}
    </div>
  </div>;
}
