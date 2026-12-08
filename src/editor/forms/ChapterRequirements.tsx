import { useState } from "react";
import type { Campaign, Chapter } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { localized } from "../preview";
import { PrerequisiteOptions } from "./Dependencies";
import { useFieldIssues } from "./FieldIssues";

export function ChapterRequirements({ campaign, chapter }: { campaign: Campaign; chapter: Chapter }) {
  const { updateChapter, lang, editLocale } = useEditor();
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const { attributes, feedback } = useFieldIssues("requires");
  const requirement = chapter.requires;
  const explicit = requirement && "quests" in requirement ? requirement : undefined;
  const selection = explicit ?? { quests: [], mode: "all" as const };
  const showPicker = Boolean(explicit || picking);
  const ordered = [...campaign.chapters].sort((a, b) => a.order - b.order);
  const previous = ordered[ordered.findIndex(value => value.id === chapter.id) - 1];
  const title = (key: string) => localized(lang, editLocale, key);
  const update = (patch: Pick<Chapter, "requires" | "hiddenUntilUnlocked">) =>
    updateChapter(chapter.id, { requires: requirement, hiddenUntilUnlocked: chapter.hiddenUntilUnlocked, ...patch });
  return <section>
    <p>{uiText("必做任务")} · {campaign.quests.filter(quest => quest.chapterId === chapter.id).length || uiText("无必做任务")}</p>
    <label className="field">{uiText("章节解锁")}
      <select {...attributes} value={showPicker ? "quests" : requirement ? "previous" : "none"} onChange={event => {
        const mode = event.target.value;
        setPicking(mode === "quests");
        setQuery("");
        if (mode !== "quests") update({ requires: mode === "previous" ? { previousChapter: true } : undefined });
      }}>
        <option value="none">{uiText("无要求")}</option>
        <option value="quests">{uiText("指定任务")}</option>
        <option value="previous">{uiText("上一章")}{previous ? ` · ${title(previous.titleKey)}` : ""}</option>
      </select>
      {feedback}
    </label>
    {showPicker && <>
      <label className="field">{uiText("依赖组合")}
        <select disabled={!explicit} value={selection.mode} onChange={event => update({ requires: { ...selection, mode: event.target.value as "all" | "any" } })}>
          <option value="all">{uiText("全部")}</option><option value="any">{uiText("任一")}</option>
        </select>
      </label>
      <div className="dependency-tags">{selection.quests.map(id => {
        const quest = campaign.quests.find(value => value.id === id);
        return <span className="dependency-tag" key={id}>{quest ? title(quest.titleKey) : id}
          <button type="button" aria-label={uiText("移除依赖 {name}").replace("{name}", id)}
            onClick={() => {
              const quests = selection.quests.filter(value => value !== id);
              setPicking(!quests.length);
              update({ requires: quests.length ? { ...selection, quests } : undefined });
            }}>×</button>
        </span>;
      })}</div>
      <label className="field">{uiText("前置任务")}
        <input value={query} placeholder={uiText("搜索标题或 ID")} onChange={event => setQuery(event.target.value)} />
      </label>
      {query.trim() && <PrerequisiteOptions quests={campaign.quests.filter(quest => quest.chapterId !== chapter.id &&
        !selection.quests.includes(quest.id) && [quest.id, title(quest.titleKey)].some(value => value.toLowerCase().includes(query.trim().toLowerCase())))}
        title={quest => title(quest.titleKey)} onSelect={id => {
          update({ requires: { ...selection, quests: [...selection.quests, id] } });
          setQuery("");
        }} />}
    </>}
    <label className="field-check"><input type="checkbox" checked={chapter.hiddenUntilUnlocked ?? false}
      onChange={event => update({ hiddenUntilUnlocked: event.target.checked })} />{uiText("未解锁时隐藏章节")}</label>
  </section>;
}
