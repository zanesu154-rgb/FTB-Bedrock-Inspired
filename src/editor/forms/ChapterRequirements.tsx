import { MiddleSelect } from "../../ui/MiddleSelect";
import { useState } from "react";
import type { Campaign, Chapter } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { localized } from "../preview";
import { PrerequisiteOptions } from "./Dependencies";
import { useFieldIssues } from "./FieldIssues";

export function ChapterRequirements({ campaign, chapter }: { campaign: Campaign; chapter: Chapter }) {
  const { updateChapter, lang, locale } = useEditor();
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const { attributes, feedback } = useFieldIssues("requires");
  const requirement = chapter.requires;
  const explicit = requirement && "quests" in requirement ? requirement : undefined;
  const selection = explicit ?? { quests: [], mode: "all" as const };
  const showPicker = Boolean(explicit || picking);
  const ordered = [...campaign.chapters].sort((a, b) => a.order - b.order);
  const previous = ordered[ordered.findIndex(value => value.id === chapter.id) - 1];
  const title = (key: string) => localized(lang, locale, key);
  const update = (patch: Pick<Chapter, "requires" | "hiddenUntilUnlocked">) =>
    updateChapter(chapter.id, { requires: requirement, hiddenUntilUnlocked: chapter.hiddenUntilUnlocked, ...patch });
  return <section>
    <p>{uiText("ui.requiredQuests")} · {campaign.quests.filter(quest => quest.chapterId === chapter.id).length || uiText("ui.noRequiredQuests")}</p>
    <label className="field">{uiText("ui.chapterUnlock")}
      <MiddleSelect {...attributes} value={showPicker ? "quests" : requirement ? "previous" : "none"} onChange={event => {
        const mode = event.target.value;
        setPicking(mode === "quests");
        setQuery("");
        if (mode !== "quests") update({ requires: mode === "previous" ? { previousChapter: true } : undefined });
      }}>
        <option value="none">{uiText("ui.noRequirements")}</option>
        <option value="quests">{uiText("ui.specificQuests")}</option>
        <option value="previous">{uiText("ui.previousChapter")}{previous ? ` · ${title(previous.titleKey)}` : ""}</option>
      </MiddleSelect>
      {feedback}
    </label>
    {showPicker && <>
      <label className="field">{uiText("ui.dependencyMode")}
        <MiddleSelect disabled={!explicit} value={selection.mode} onChange={event => update({ requires: { ...selection, mode: event.target.value as "all" | "any" } })}>
          <option value="all">{uiText("ui.all")}</option><option value="any">{uiText("ui.any")}</option>
        </MiddleSelect>
      </label>
      <div className="dependency-tags">{selection.quests.map(id => {
        const quest = campaign.quests.find(value => value.id === id);
        return <span className="dependency-tag" key={id}>{quest ? title(quest.titleKey) : id}
          <button type="button" aria-label={uiText("ui.removePrerequisiteName").replace("{name}", id)}
            onClick={() => {
              const quests = selection.quests.filter(value => value !== id);
              setPicking(!quests.length);
              update({ requires: quests.length ? { ...selection, quests } : undefined });
            }}>×</button>
        </span>;
      })}</div>
      <label className="field">{uiText("ui.prerequisiteQuests")}
        <input value={query} placeholder={uiText("ui.searchTitlesOrIDs")} onChange={event => setQuery(event.target.value)} />
      </label>
      {query.trim() && <PrerequisiteOptions quests={campaign.quests.filter(quest => quest.chapterId !== chapter.id &&
        !selection.quests.includes(quest.id) && [quest.id, title(quest.titleKey)].some(value => value.toLowerCase().includes(query.trim().toLowerCase())))}
        title={quest => title(quest.titleKey)} onSelect={id => {
          update({ requires: { ...selection, quests: [...selection.quests, id] } });
          setQuery("");
        }} />}
    </>}
    <label className="field-check"><input type="checkbox" checked={chapter.hiddenUntilUnlocked ?? false}
      onChange={event => update({ hiddenUntilUnlocked: event.target.checked })} />{uiText("ui.hideChapterUntilUnlocked")}</label>
  </section>;
}
