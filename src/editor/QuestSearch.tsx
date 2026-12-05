import { useState } from "react";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { editorArtwork, useReleaseArt } from "./releaseArt";
import { localized } from "./preview";
import { jumpToQuest, searchQuests } from "./questSearch";

export function QuestSearch({ close }: { close: () => void }) {
  const { config, campaignId, lang, editLocale, itemNames, iconUrls, uploadedIconIds, skinId } = useEditor();
  const release = useReleaseArt();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const campaign = config.campaigns.find(entry => entry.id === campaignId);
  const results = campaign ? searchQuests(campaign, query, { locale: editLocale, lang, itemNames }) : [];
  const choose = (index: number) => {
    const quest = results[index];
    if (quest) { close(); jumpToQuest(campaignId, quest); }
  };
  return <Modal title={uiText("查找任务")} onClose={close} onSubmit={() => choose(active)} footer={null}>
    <label className="field">{uiText("搜索标题、ID、物品或实体")}
      <input autoFocus value={query} onChange={event => { setQuery(event.target.value); setActive(0); }}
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
      const icon = editorArtwork(quest.icon, iconUrls, release, uploadedIconIds, skinId);
      return <button key={quest.id} type="button" id={`quest-result-${index}`} aria-current={index === active} onClick={() => choose(index)}>
        {icon && <img src={icon} alt="" />}
        <span><strong>{localized(lang, editLocale, quest.titleKey) || quest.id}</strong>
          <small>{chapter ? localized(lang, editLocale, chapter.titleKey) : quest.chapterId} / {quest.pageId}</small>
        </span><code>{quest.id}</code>
      </button>;
    })}</div>
    {!results.length && <p>{uiText("没有匹配的任务")}</p>}
  </Modal>;
}
