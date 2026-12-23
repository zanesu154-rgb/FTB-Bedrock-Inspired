import { useMemo, useState } from "react";
import { EXCLUSIVE_LIMIT, exclusivePeers, requiredQuests } from "../../schema/exclusive";
import type { Quest } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { localized } from "../preview";
import { jumpToQuest } from "../questSearch";
import { editorArtwork, useReleaseArt } from "../releaseArt";
import { PrerequisiteOptions } from "./Dependencies";
import { useFieldIssues } from "./FieldIssues";

/** The other quests this one shuts out, docs/spec/exclusive-quests.md §4. */
export function ExclusiveGroup({ quest }: { quest: Quest }) {
  const { config, campaignId, iconUrls, uploadedIconIds, locale, lang, setExclusive } = useEditor();
  const release = useReleaseArt();
  const campaign = config.campaigns.find(entry => entry.id === campaignId);
  const [query, setQuery] = useState("");
  const [show, setShow] = useState(false);
  const { attributes, feedback } = useFieldIssues("exclusiveGroup");
  const title = (entry: Quest) => localized(lang, locale, entry.titleKey) || entry.id;
  const icon = (entry: Quest) => editorArtwork(entry.icon, iconUrls, release, uploadedIconIds);
  const peers = campaign ? exclusivePeers(campaign, quest) : [];
  const needle = query.trim().toLowerCase();
  const candidates = useMemo(() => {
    if (!campaign || !show) return [];
    const needs = requiredQuests(campaign).quests;
    // A quest on the way to another cannot compete with it; quests of another group stay where they are.
    return campaign.quests.filter(entry => entry.id !== quest.id && !entry.exclusiveGroup && !entry.repeatable &&
      !needs.get(entry.id)?.has(quest.id) && !needs.get(quest.id)?.has(entry.id));
  }, [campaign, quest.id, show]);
  if (!campaign) return null;
  const add = (id: string) => {
    if (quest.exclusiveGroup) setExclusive([id], quest.exclusiveGroup);
    else setExclusive([quest.id, id]);
    setQuery("");
  };
  const full = peers.length + 1 >= EXCLUSIVE_LIMIT;
  return <div className="dependency-picker exclusive-group" data-exclusive={peers.length || undefined} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setShow(false);
  }}>
    <h3 className="quest-options-title">{uiText("ui.exclusive")}</h3>
    {peers.length > 0 && <>
      <div className="dependency-tags">{peers.map(entry => {
        const source = icon(entry);
        return <span className="dependency-tag" key={entry.id} data-id={entry.id}>
          {source && <img className="editor-icon" src={source} alt="" />}
          <button type="button" className="dependency-location" onClick={() => jumpToQuest(campaignId, entry)}>{title(entry)}</button>
          <button type="button" aria-label={uiText("ui.exclusiveRemove").replace("{name}", () => title(entry))}
            onClick={() => setExclusive([entry.id], null)}>×</button>
        </span>;
      })}</div>
      <small className="field-hint">{uiText("ui.exclusiveHint")}</small>
      <button type="button" className="ghost" onClick={() => setExclusive([quest.id, ...peers.map(entry => entry.id)], null)}>{uiText("ui.exclusiveDissolve")}</button>
    </>}
    {full ? feedback : <label className="field">{uiText("ui.exclusiveAdd")}
      <input {...attributes} disabled={Boolean(quest.repeatable)} value={query} placeholder={uiText("ui.searchTitlesOrIDs")}
        onChange={event => setQuery(event.target.value)} onFocus={() => setShow(true)}
        onKeyDown={event => { if (event.key === "Escape") setShow(false); }} />
      {feedback}
      {quest.repeatable && <small className="field-hint">{uiText("ui.exclusiveRepeatable")}</small>}
    </label>}
    {show && !full && <PrerequisiteOptions quests={candidates.filter(entry => entry.id.toLowerCase().includes(needle) || title(entry).toLowerCase().includes(needle))}
      title={title} icon={icon} onSelect={add} />}
  </div>;
}
