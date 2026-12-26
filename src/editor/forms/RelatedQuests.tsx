import { useRef, useState } from "react";
import type { Quest } from "../../schema/quest";
import { linkedQuestIds, RELATED_LIMIT } from "../../schema/related";
import { useEditor } from "../../store/editorStore";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { Switch } from "../../ui/Switch";
import { uiText } from "../../ui/siteLanguage";
import { localized } from "../preview";
import { jumpToQuest } from "../questSearch";
import { QuestSearch } from "../QuestSearch";
import { editorArtwork, useReleaseArt } from "../releaseArt";
import { Caption, projectField } from "./Field";
import { useFieldIssues } from "./FieldIssues";

type Setting = NonNullable<Quest["related"]>;

/** Which quests the details of this quest list (docs/spec/related-quests.md §5). */
export function RelatedQuests({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  const { config, campaignId, lang, locale, iconUrls, uploadedIconIds } = useEditor();
  const release = useReleaseArt();
  const [adding, setAdding] = useState(false);
  const { attributes, feedback } = useFieldIssues("related");
  const all = config.campaigns.find(entry => entry.id === campaignId)?.quests ?? [];
  const { related } = quest;
  const picks = related?.quests ?? [];
  const linked = linkedQuestIds({ quests: all }, quest, lang).filter(id => !picks.includes(id));
  const set = (patch: Partial<Setting>) => {
    // Unset fields are left out, so the saved project stays small.
    const next = Object.fromEntries(Object.entries({ ...related, ...patch }).filter(([, value]) => value !== undefined && !(Array.isArray(value) && !value.length)));
    onChange({ related: next as Setting });
  };
  const row = (id: string, index?: number) => {
    const entry = all.find(value => value.id === id);
    const name = entry ? localized(lang, locale, entry.titleKey) || id : id;
    const icon = entry && editorArtwork(entry.icon, iconUrls, release, uploadedIconIds);
    const move = (by: number) => {
      const list = [...picks];
      list.splice(index! + by, 0, ...list.splice(index!, 1));
      set({ quests: list });
    };
    return <div key={id} className="recipe-row" data-related-row={id}>
      <button type="button" className="recipe-open" disabled={!entry} onClick={() => entry && jumpToQuest(campaignId, entry)}>
        <span className="recipe-row-art">{icon && <img className="editor-icon" src={icon} alt="" />}</span>
        <span><strong>{name}</strong><small>{index === undefined ? uiText("ui.related.fromLink") : id}</small></span>
      </button>
      {index !== undefined && <>
        <button type="button" className="ghost" disabled={!index} aria-label={uiText("ui.moveUp")} title={uiText("ui.moveUp")} onClick={() => move(-1)}>↑</button>
        <button type="button" className="ghost" disabled={index === picks.length - 1} aria-label={uiText("ui.moveDown")} title={uiText("ui.moveDown")} onClick={() => move(1)}>↓</button>
        <button type="button" className="ghost" aria-label={uiText("ui.delete")} title={uiText("ui.delete")} onClick={() => set({ quests: picks.filter(value => value !== id) })}>×</button>
      </>}
    </div>;
  };
  return <div className="related-list" {...attributes} data-related-form="">
    <Switch checked={!!related} onChange={enabled => onChange({ related: enabled ? { deps: true } : undefined })}>{uiText("ui.related.show")}</Switch>
    {related && <>
      <Switch checked={!!related.deps} onChange={enabled => set({ deps: enabled || undefined })}>{uiText("ui.related.listDeps")}</Switch>
      {picks.map((id, index) => row(id, index))}
      {linked.map(id => row(id))}
      {picks.length < RELATED_LIMIT && <button type="button" data-related-add="" onClick={() => setAdding(true)}>+ {uiText("ui.related.add")}</button>}
      <Caption text="ui.related.limit" />
      <label className="field">{uiText("ui.related.hidden")}
        <MiddleSelect aria-label={uiText("ui.related.hidden")} value={related.hidden ?? "follow"}
          onChange={event => set({ hidden: event.target.value === "follow" ? undefined : event.target.value as Setting["hidden"] })}>
          <option value="follow">{uiText("ui.related.follow")}</option>
          <option value="secret">{uiText("ui.related.secret")}</option>
          <option value="hint">{uiText("ui.related.hint")}</option>
        </MiddleSelect>
      </label>
    </>}
    {feedback}
    {adding && <QuestSearch title={uiText("ui.related.add")} close={() => setAdding(false)}
      accepts={entry => entry.id !== quest.id && !picks.includes(entry.id)} choose={entry => set({ quests: [...picks, entry.id] })} />}
  </div>;
}

/** `hidden` hides only the button: opening the search takes focus from the text box, and the search has to outlive it.
 * Puts a quest link into the description at the cursor. `field` finds the open text box, if there is one. */
export function InsertLink({ quest, field, className, hidden }: { quest: Quest; hidden?: boolean; field: () => HTMLTextAreaElement | null | undefined; className?: string }) {
  const [open, setOpen] = useState(false);
  const range = useRef<{ value: string; from: number; to: number }>(undefined);
  const { lang, locale, addQuestLink } = useEditor();
  return <>
    <button type="button" className={className ?? "ghost"} data-insert-link="" data-tour="insert-link" hidden={hidden} title={uiText("ui.related.insertHint")}
      // Keep the text box focused until its selection is read.
      onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}
      onClick={() => {
        const box = field(), active = document.activeElement;
        // Another open field of this quest may hold a newer text; leaving it saves that.
        if (box !== active && active instanceof HTMLElement && active.matches("input, textarea")) active.blur();
        const now = useEditor.getState();
        const value = box && box === active ? box.value : projectField(now.lang, now.locale, quest.descriptionKey).value;
        range.current = { value, from: box && box === active ? box.selectionStart : value.length, to: box && box === active ? box.selectionEnd : value.length };
        setOpen(true);
      }}>{uiText("ui.related.insert")}</button>
    {open && <QuestSearch title={uiText("ui.related.insert")} close={() => setOpen(false)} accepts={entry => entry.id !== quest.id}
      choose={target => {
        const { value, from, to } = range.current!;
        // Brackets and line breaks would end the link early.
        const caption = value.slice(from, to).replace(/[\[\]\n]+/g, " ").trim() || localized(lang, locale, target.titleKey).replace(/§./g, "").replace(/[\[\]\n]+/g, " ").trim();
        const link = caption ? `[${caption}](quest:${target.id})` : `(quest:${target.id})`;
        addQuestLink(quest.id, value.slice(0, from) + link + value.slice(to));
      }} />}
  </>;
}

/** The section's switch for several selected quests. */
export function RelatedToggle({ quests, change }: { quests: Quest[]; change: (enabled: boolean) => void }) {
  const count = quests.filter(quest => quest.related).length;
  return <label className="field-check">
    <input type="checkbox" checked={count > 0 && count === quests.length}
      ref={element => { if (element) element.indeterminate = count > 0 && count < quests.length; }}
      onChange={event => change(event.target.checked)} />
    <span>{uiText("ui.related.show")}</span>
  </label>;
}
