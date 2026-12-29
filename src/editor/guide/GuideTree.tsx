import { useRef, useState } from "react";
import { addCategory, addEntry, copyOfCategory, copyOfEntry, moveCategory, moveEntry, patchCategory, patchEntry, removeCategory, removeEntry, sendEntry } from "../../guide/edit";
import { GUIDE_LIMITS, type Guide } from "../../guide/schema";
import { uiText as dictionaryText } from "../../i18n/messages";
import { resolveProjectText } from "../../schema/projectText";
import type { Issue } from "../../schema/validate";
import { projectLocales, useEditor } from "../../store/editorStore";
import { MiddleText } from "../../ui/MiddleText";
import { uiText } from "../../ui/siteLanguage";
import { openContextMenu, useMenuLongPress } from "../ContextMenu";
import { ResourcePicker } from "../ResourcePicker";
import { GuideIcon } from "./GuideSpread";
import { useGuideView, validPlace } from "./place";

type Row = { kind: "category" | "entry"; id: string };
type Side = "before" | "after" | "inside";

/** Categories and their entries. An entry can be dragged beside another one or onto a category. */
export function GuideTree({ guide, issues, onOpen }: { guide: Guide; issues: Issue[]; onOpen: () => void }) {
  const { lang, locale, siteLocale, editGuide, setLang } = useEditor();
  const view = useGuideView(), place = validPlace(guide, view.place);
  const [renaming, setRenaming] = useState<string>();
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [icon, setIcon] = useState<{ id: string; choose: (id: string) => void }>();
  const [mark, setMark] = useState<{ id: string; side: Side }>();
  const dragged = useRef<Row>(undefined);
  const press = useMenuLongPress();
  const name = (key: string) => resolveProjectText(lang, locale, key).value;
  const draft = { guide, lang }, locales = projectLocales(siteLocale, locale);
  const apply = (next: { guide: Guide; lang: typeof lang; id: string }, kind: Row["kind"], rename = true) => {
    editGuide(next.guide, next.lang);
    view.open({ kind, id: next.id });
    if (rename) setRenaming(next.id);
  };
  const newEntry = (category: string, after?: string) => { setFolded(current => ({ ...current, [category]: false })); apply(addEntry(draft, locales, category, after), "entry"); };
  const fullEntries = guide.entries.length >= GUIDE_LIMITS.entries, fullCategories = guide.categories.length >= GUIDE_LIMITS.categories;

  const accepts = (target: Row, side: Side) => dragged.current && dragged.current.id !== target.id && (dragged.current.kind === target.kind ? side !== "inside" : dragged.current.kind === "entry");
  const drop = (target: Row, side: Side) => {
    const source = dragged.current;
    if (!source || !accepts(target, side)) return;
    if (side === "inside") editGuide(sendEntry(guide, source.id, target.id));
    else editGuide((source.kind === "category" ? moveCategory : moveEntry)(guide, source.id, target.id, side));
  };
  const row = ({ kind, id }: Row, titleKey: string, iconId: string, more?: string) => {
    const title = name(titleKey) || uiText("ui.guide.nameHint");
    if (renaming === id) return <input className="tree-rename" aria-label={uiText("ui.rename")} autoFocus defaultValue={name(titleKey)} onFocus={event => event.target.select()}
      onBlur={event => {
        const text = event.target.value.trim();
        if (text && text !== name(titleKey)) setLang(locale, titleKey, text);
        setRenaming(undefined);
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") { event.currentTarget.value = ""; event.currentTarget.blur(); }
      }} />;
    const siblings: Row["id"][] = (kind === "category" ? guide.categories : guide.entries.filter(entry => entry.categoryId === more)).map(item => item.id);
    const index = siblings.indexOf(id), move = kind === "category" ? moveCategory : moveEntry;
    const open = () => { view.open({ kind, id }); onOpen(); };
    const menu = (x: number, y: number) => openContextMenu(x, y, [
      ...(kind === "category" ? [{ label: uiText("ui.guide.addEntry"), disabled: fullEntries, run: () => newEntry(id) }]
        : [{ label: uiText("ui.guide.addEntryBelow"), disabled: fullEntries, run: () => newEntry(more!, id) }]),
      { label: uiText("ui.moveUp"), disabled: !index, run: () => editGuide(move(guide, id, siblings[index - 1], "before")) },
      { label: uiText("ui.moveDown"), disabled: index === siblings.length - 1, run: () => editGuide(move(guide, id, siblings[index + 1], "after")) },
      { label: uiText("ui.rename"), run: () => setRenaming(id) },
      { label: uiText("ui.setIcon"), run: () => setIcon({ id: iconId, choose: value => editGuide((kind === "category" ? patchCategory : patchEntry)(guide, id, { icon: value })) }) },
      { label: uiText("ui.copy"), disabled: kind === "entry" ? fullEntries : fullCategories || guide.entries.length + guide.entries.filter(entry => entry.categoryId === id).length > GUIDE_LIMITS.entries,
        run: () => apply((kind === "category" ? copyOfCategory : copyOfEntry)(draft, id), kind, false) },
      { label: uiText("ui.delete"), run: () => {
        const count = kind === "category" ? guide.entries.filter(entry => entry.categoryId === id).length : 0;
        if (!count || window.confirm(dictionaryText("ui.guide.deleteCategory", { name: title, n: count }))) editGuide((kind === "category" ? removeCategory : removeEntry)(guide, id));
      } },
    ]);
    const side = (event: React.DragEvent<HTMLElement>): Side => {
      if (dragged.current?.kind !== kind) return "inside";
      const { top, height } = event.currentTarget.getBoundingClientRect();
      return event.clientY < top + height / 2 ? "before" : "after";
    };
    const found = issues.filter(issue => issue.loc?.guide?.id === id), clear = () => { dragged.current = undefined; setMark(undefined); };
    return <button type="button" draggable data-guide-row={id} className={"tree-entry" + (place.kind === kind && place.id === id ? " active" : "")} title={title}
      data-insertion={mark?.id === id ? mark.side : undefined}
      onClick={() => { if (!press.suppressClick()) open(); }} onDoubleClick={() => setRenaming(id)}
      onContextMenu={event => { event.preventDefault(); menu(event.clientX, event.clientY); }}
      onPointerDown={event => press.begin(event, menu)} onPointerMove={press.move} onPointerUp={press.clear} onPointerCancel={press.clear}
      onDragStart={event => { press.clear(); dragged.current = { kind, id }; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", id); }}
      onDragEnd={clear}
      onDragOver={event => {
        const at = side(event);
        if (!accepts({ kind, id }, at)) return;
        event.preventDefault();
        if (mark?.id !== id || mark.side !== at) setMark({ id, side: at });
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMark(current => current?.id === id ? undefined : current); }}
      onDrop={event => { event.preventDefault(); drop({ kind, id }, side(event)); clear(); }}>
      <GuideIcon id={iconId} /><MiddleText>{title}</MiddleText>
      {found.length > 0 && <small className="guide-row-issue" data-severity={found.some(issue => issue.severity === "error") ? "error" : "warning"} title={found.map(issue => issue.message).join("\n")}>!</small>}
    </button>;
  };
  return <aside className="pack-col guide-tree">
    <button type="button" className={"tree-entry" + (place.kind === "home" ? " active" : "")} onClick={() => { view.open({ kind: "home" }); onOpen(); }}>
      <MiddleText>{name(guide.titleKey) || uiText("ui.guide.nameHint")}</MiddleText><small>{uiText("ui.guide.home")}</small></button>
    {guide.categories.map(category => {
      const entries = guide.entries.filter(entry => entry.categoryId === category.id), closed = folded[category.id];
      return <div key={category.id}>
        <div className="guide-category"><button type="button" className="guide-fold" aria-expanded={!closed} aria-label={uiText("ui.guide.fold")}
          onClick={() => setFolded(current => ({ ...current, [category.id]: !closed }))}>{closed ? "▸" : "▾"}</button>{row({ kind: "category", id: category.id }, category.titleKey, category.icon)}</div>
        {!closed && <div className="tree-children">{entries.map(entry => <div key={entry.id}>{row({ kind: "entry", id: entry.id }, entry.titleKey, entry.icon, category.id)}</div>)}
          <button type="button" className="tree-btn guide-add" disabled={fullEntries} onClick={() => newEntry(category.id)}>＋ {uiText("ui.guide.addEntry")}</button></div>}
      </div>;
    })}
    <button type="button" className="tree-btn guide-add" disabled={fullCategories} onClick={() => apply(addCategory(draft, locales), "category")}>＋ {uiText("ui.guide.addCategory")}</button>
    {icon && <ResourcePicker target={{ kind: "item", id: icon.id }} onClose={() => setIcon(undefined)} onCommit={id => { icon.choose(id); setIcon(undefined); }} />}
  </aside>;
}
