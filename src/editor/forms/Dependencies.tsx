import { jumpToQuest } from "../questSearch";
import { blockedPrerequisites } from "../../schema/dependencies";
import { useEffect, useState } from "react";
import { localized } from "../preview";
import { editorArtwork, useReleaseArt } from "../releaseArt";
import type { Quest } from "../../schema/quest";
import { questDepMode } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { useDependencyHighlight } from "./dependencyHighlight";
import { useFieldIssues } from "./FieldIssues";

export function Dependencies({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  const { config, campaignId, iconUrls, uploadedIconIds, skinId, editLocale, lang, addDep, removeDep } = useEditor();
  const release = useReleaseArt();
  const campaign = config.campaigns.find(entry => entry.id === campaignId);
  const all = campaign?.quests ?? [];
  const [query, setQuery] = useState("");
  const [show, setShow] = useState(false);
  const { attributes, feedback } = useFieldIssues("deps");
  const title = (entry: Quest) => localized(lang, editLocale, entry.titleKey) || entry.id;
  const icon = (entry: Quest) => editorArtwork(entry.icon, iconUrls, release, uploadedIconIds, skinId);
  const highlight = (id: string | null) => useDependencyHighlight.setState({ id });
  useEffect(() => () => useDependencyHighlight.setState({ id: null }), []);
  const needle = query.trim().toLowerCase();
  const blocked = blockedPrerequisites(all, quest.id);
  const candidates = all.filter(entry => !blocked.has(entry.id) && !quest.deps.includes(entry.id) &&
    (entry.id.toLowerCase().includes(needle) || title(entry).toLowerCase().includes(needle)));
  const add = (id: string) => { addDep(id, quest.id); setQuery(""); };
  return <div className="dependency-picker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setShow(false);
  }}>
    <div className="dependency-tags">{quest.deps.map(id => {
      const entry = all.find(entry => entry.id === id);
      const source = entry && icon(entry);
      const local = entry?.chapterId === quest.chapterId && entry.pageId === quest.pageId;
      const label = entry ? title(entry) : id;
      return <span className="dependency-tag" key={id} onMouseEnter={() => { if (local) highlight(id); }}
        onMouseLeave={() => highlight(null)} onFocus={() => { if (local) highlight(id); }} onBlur={() => highlight(null)}>
        {source && <img src={source} alt="" />}
        <span>{label}</span>
        {entry && !local && <button type="button" className="dependency-location"
          title={`${localized(lang, editLocale, campaign?.chapters.find(chapter => chapter.id === entry.chapterId)?.titleKey ?? entry.chapterId)} / ${entry.pageId}`}
          onClick={() => jumpToQuest(campaignId, entry)}>{uiText(entry.chapterId === quest.chapterId ? "其他页" : "其他章")}</button>}
        <button type="button" aria-label={uiText("移除依赖 {name}").replace("{name}", () => label)} onClick={() => {
          highlight(null);
          removeDep(id, quest.id);
        }}>×</button>
      </span>;
    })}</div>
    <div className="dependency-fields">
      <label className="field">{uiText("前置任务")}
        <input {...attributes} value={query} placeholder={uiText("搜索标题或 ID")} onChange={event => setQuery(event.target.value)}
          onFocus={() => setShow(true)} onKeyDown={event => {
            if (event.key === "Escape") setShow(false);
            if (event.key === "Enter" && show && candidates[0]) { event.preventDefault(); add(candidates[0].id); }
          }} />
        {feedback}
      </label>
      <label className="field">{uiText("依赖组合")}
        <select aria-label={uiText("依赖组合")} value={questDepMode(quest)} onChange={event => onChange({ depMode: event.target.value as "all" | "any" })}>
          <option value="all">{uiText("全部")}</option><option value="any">{uiText("任一")}</option>
        </select>
      </label>
    </div>
    {show && <div className="dependency-options">
      {candidates.map(entry => {
        const otherChapter = entry.chapterId !== quest.chapterId;
        const elsewhere = otherChapter || entry.pageId !== quest.pageId;
        const chapter = campaign?.chapters.find(chapter => chapter.id === entry.chapterId);
        const source = icon(entry);
        return <button type="button" key={entry.id} onClick={() => add(entry.id)}>
          {source && <img src={source} alt="" />}
          <span><strong>{title(entry)}</strong><small>{entry.id}</small>
            {elsewhere && <small className="dependency-location">
              {uiText(otherChapter ? "其他章" : "其他页")} · {chapter ? localized(lang, editLocale, chapter.titleKey) || chapter.id : entry.chapterId} / {entry.pageId}
            </small>}
          </span>
        </button>;
      })}
      {!candidates.length && <small>{uiText("没有匹配的任务")}</small>}
    </div>}
  </div>;
}
