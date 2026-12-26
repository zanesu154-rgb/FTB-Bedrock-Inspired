import { useState } from "react";
import type { Quest } from "../schema/quest";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { editorArtwork, useReleaseArt } from "./releaseArt";
import { localized } from "./preview";
import { jumpToQuest, searchQuests } from "./questSearch";

export function QuestSearch({ close, title = uiText("ui.findQuests"), accepts, choose: pick }: {
  close: () => void; title?: string; accepts?: (quest: Quest) => boolean; choose?: (quest: Quest) => void;
}) {
  const { config, campaignId, lang, locale, itemNames, iconUrls, uploadedIconIds } = useEditor();
  const release = useReleaseArt();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const campaign = config.campaigns.find(entry => entry.id === campaignId);
  const results = campaign ? searchQuests(campaign, query, { locale, lang, itemNames }).filter(quest => !accepts || accepts(quest)) : [];
  const choose = (index: number) => {
    const quest = results[index];
    if (quest) { close(); (pick ?? (quest => jumpToQuest(campaignId, quest)))(quest); }
  };
  return <Modal title={title} onClose={close} onSubmit={() => choose(active)} footer={null}>
    <label className="field">{uiText("ui.searchTitlesIDsItemsOrEntities")}
      <input data-tour="quest-query" autoFocus value={query} onChange={event => { setQuery(event.target.value); setActive(0); }}
        onKeyDown={event => {
          if (!results.length || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          event.preventDefault();
          const next = (active + results.length + (event.key === "ArrowDown" ? 1 : -1)) % results.length;
          setActive(next);
          document.getElementById(`quest-result-${next}`)?.scrollIntoView({ block: "nearest" });
        }} />
    </label>
    <div className="quest-search-results">{results.map((quest, index) => {
      const chapter = campaign?.chapters.find(entry => entry.id === quest.chapterId);
      const icon = editorArtwork(quest.icon, iconUrls, release, uploadedIconIds);
      return <button key={quest.id} type="button" data-tour={"found-" + quest.id} id={`quest-result-${index}`} aria-current={index === active} onClick={() => choose(index)}>
        {icon && <img className="editor-icon" src={icon} alt="" />}
        <span><strong>{localized(lang, locale, quest.titleKey) || quest.id}</strong>
          <small>{chapter ? localized(lang, locale, chapter.titleKey) : quest.chapterId} / {quest.pageId}</small>
        </span><code>{quest.id}</code>
      </button>;
    })}</div>
    {!results.length && <p>{uiText("ui.noMatchingQuests")}</p>}
  </Modal>;
}
