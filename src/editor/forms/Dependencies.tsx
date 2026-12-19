import { REVEAL_LIMIT, revealGroup, type RevealMode, revealIds, separateReveal } from "../../schema/reveal";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { jumpToQuest } from "../questSearch";
import { deadlockPath } from "../../schema/dependencies";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { localized } from "../preview";
import { editorArtwork, useReleaseArt } from "../releaseArt";
import type { Quest } from "../../schema/quest";
import { questDepMode } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { useDependencyHighlight } from "./dependencyHighlight";
import { useFieldIssues } from "./FieldIssues";

export function PrerequisiteOptions({ quests, title, icon, location, onSelect }: {
  quests: readonly Quest[]; title: (quest: Quest) => string; icon?: (quest: Quest) => string | null | undefined;
  location?: (quest: Quest) => ReactNode; onSelect: (id: string) => void;
}) {
  return <div className="dependency-options">
    {quests.map(quest => {
      const source = icon?.(quest);
      return <button key={quest.id} type="button" onClick={() => onSelect(quest.id)}>
        {source && <img className="editor-icon" src={source} alt="" />}
        <span><strong>{title(quest)}</strong><small>{quest.id}</small>{location?.(quest)}</span>
      </button>;
    })}
    {!quests.length && <small>{uiText("ui.noMatchingQuests")}</small>}
  </div>;
}

export function Dependencies({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  const { config, campaignId, iconUrls, uploadedIconIds, locale, lang, addDep, removeDep, setDepRow } = useEditor();
  const release = useReleaseArt();
  const campaign = config.campaigns.find(entry => entry.id === campaignId);
  const all = campaign?.quests ?? [];
  const [query, setQuery] = useState("");
  const [show, setShow] = useState(false);
  const { attributes, feedback } = useFieldIssues("deps");
  const title = (entry: Quest) => localized(lang, locale, entry.titleKey) || entry.id;
  const icon = (entry: Quest) => editorArtwork(entry.icon, iconUrls, release, uploadedIconIds);
  const highlight = (id: string | null) => useDependencyHighlight.setState({ id });
  useEffect(() => () => useDependencyHighlight.setState({ id: null }), []);
  const needle = query.trim().toLowerCase();
  const blocked = useMemo(() => new Set(all.filter(entry => entry.id === quest.id || (campaign && deadlockPath({
    ...campaign, quests: all.map(value => value.id === quest.id ? { ...value, deps: [...value.deps, entry.id] } : value),
  }, quest.id))).map(entry => entry.id)), [all, campaign, quest.id]);
  const countField = useFieldIssues("depCount");
  const split = separateReveal(quest);
  const display = revealIds(quest);
  const mode = quest.reveal?.mode;
  const setMode = (value: RevealMode) => onChange({ reveal: revealGroup(quest.deps, display, value) });
  const rows = split ? [...new Set([...quest.deps, ...display])] : quest.deps;
  const full = !!quest.reveal && display.length >= REVEAL_LIMIT;
  const candidates = all.filter(entry => !blocked.has(entry.id) && !rows.includes(entry.id) &&
    (entry.id.toLowerCase().includes(needle) || title(entry).toLowerCase().includes(needle)));
  const add = (id: string) => { if (full) return; addDep(id, quest.id); setQuery(""); };
  return <div className="dependency-picker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setShow(false);
  }}>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(135px, 100%), 1fr))", gap: 8 }}>
    <label className="field">{uiText("ui.dependencyMode")}
      <MiddleSelect aria-label={uiText("ui.dependencyMode")} value={questDepMode(quest)} onChange={event => {
        const depMode = event.target.value as Quest["depMode"];
        onChange({ depMode, depCount: depMode === "count" ? quest.depCount ?? 1 : undefined });
      }}>
        <option value="all">{uiText("ui.all")}</option><option value="any">{uiText("ui.any")}</option><option value="count">{uiText("ui.completeNPrerequisites")}</option>
      </MiddleSelect>
    </label>
    {split && display.length > 0 && <label className="field">{uiText("ui.reveal.mode")}
      <MiddleSelect aria-label={uiText("ui.reveal.mode")} disabled={display.length > REVEAL_LIMIT}
        value={typeof mode === "number" ? "count" : mode ?? "follow"}
        onChange={event => {
          const value = event.target.value;
          setMode(value === "count" ? 1 : value === "all" || value === "any" ? value : undefined);
        }}>
        <option value="follow">{uiText("ui.reveal.follow")}</option>
        <option value="all">{uiText("ui.all")}</option>
        <option value="any">{uiText("ui.any")}</option>
        <option value="count">{uiText("ui.completeNPrerequisites")}</option>
      </MiddleSelect>
    </label>}
    </div>
    {split && typeof mode === "number" && <label className="field">{uiText("ui.reveal.count")}
      <input type="number" min={1} value={mode}
        onChange={event => setMode(Math.max(1, Math.floor(Number(event.target.value) || 1)))} />
    </label>}
    {quest.depMode === "count" && <label className="field">{uiText("ui.requiredPrerequisiteCount")}
      <input {...countField.attributes} type="number" min={1} value={quest.depCount ?? 1}
        onChange={event => onChange({ depCount: Math.max(1, Math.floor(Number(event.target.value) || 1)) })} />
      {countField.feedback}
    </label>}
    <div className="dependency-tags" data-split={split || undefined}>{rows.map(id => {
      const entry = all.find(entry => entry.id === id);
      const source = entry && icon(entry);
      const local = entry?.chapterId === quest.chapterId && entry.pageId === quest.pageId;
      const label = entry ? title(entry) : id;
      return <span className="dependency-tag" key={id} data-id={id} onMouseEnter={() => { if (local) highlight(id); }}
        onMouseLeave={() => highlight(null)} onFocus={() => { if (local) highlight(id); }} onBlur={() => highlight(null)}>
        {source && <img className="editor-icon" src={source} alt="" />}
        <span>{label}</span>
        {entry && !local && <button type="button" className="dependency-location"
          title={`${localized(lang, locale, campaign?.chapters.find(chapter => chapter.id === entry.chapterId)?.titleKey ?? entry.chapterId)} / ${entry.pageId}`}
          onClick={() => jumpToQuest(campaignId, entry)}>{uiText(entry.chapterId === quest.chapterId ? "ui.otherPage" : "ui.otherChapter")}</button>}
        {split && <span className="dependency-checks">
          <label><input type="checkbox" checked={quest.deps.includes(id)}
            disabled={!quest.deps.includes(id) && blocked.has(id)}
            onChange={e => setDepRow(id, quest.id, e.target.checked, display.includes(id))} />
            {uiText("ui.reveal.unlock")}</label>
          <label><input type="checkbox" checked={display.includes(id)}
            disabled={full && !display.includes(id)}
            onChange={e => setDepRow(id, quest.id, quest.deps.includes(id), e.target.checked)} />
            {uiText("ui.reveal.display")}</label>
        </span>}
        <button type="button" aria-label={uiText("ui.removePrerequisiteName").replace("{name}", () => label)} onClick={() => {
          highlight(null);
          removeDep(id, quest.id);
        }}>×</button>
      </span>;
    })}</div>
    <div className="dependency-fields">
      <label className="field">{uiText("ui.prerequisiteQuests")}
        <input {...attributes} value={query} placeholder={uiText("ui.searchTitlesOrIDs")} onChange={event => setQuery(event.target.value)}
          onFocus={() => setShow(true)} onKeyDown={event => {
            if (event.key === "Escape") setShow(false);
            if (event.key === "Enter" && show && candidates[0]) { event.preventDefault(); add(candidates[0].id); }
          }} />
        {feedback}
      </label>
    </div>
    {full && <small>{uiText("ui.reveal.limit")}</small>}
    {show && !full && <PrerequisiteOptions quests={candidates} title={title} icon={icon} onSelect={add} location={entry => {
      const otherChapter = entry.chapterId !== quest.chapterId;
      const chapter = campaign?.chapters.find(value => value.id === entry.chapterId);
      return (otherChapter || entry.pageId !== quest.pageId) && <small className="dependency-location">
        {uiText(otherChapter ? "ui.otherChapter" : "ui.otherPage")} · {chapter ? localized(lang, locale, chapter.titleKey) || chapter.id : entry.chapterId} / {entry.pageId}
      </small>;
    }} />}
  </div>;
}
