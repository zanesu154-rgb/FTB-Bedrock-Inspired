import { useLayoutEffect, useRef, type CSSProperties, type MouseEvent } from "react";
import { addCategory, addEntry, addPart, addText, changeParts, dropText, moveOverflow, setHeading } from "../../guide/edit";
import { contentsPages, contentsSpreads, guideLines, guideTextWidth, GUIDE_BOOK as book, GUIDE_WIDE_TITLE, onlyCategory, pageFit } from "../../guide/layout";
import { GUIDE_LIMITS, type Guide, type GuidePart } from "../../guide/schema";
import gameText from "../../guide/gameText.json";
import { uiText as dictionaryText } from "../../i18n/messages";
import type { SiteLocale } from "../../i18n/registry";
import type { LangPack } from "../../schema/lang";
import { resolveProjectText } from "../../schema/projectText";
import { projectLocales, useEditor } from "../../store/editorStore";
import { publicUrl } from "../../publicUrl";
import { uiText } from "../../ui/siteLanguage";
import { openContextMenu } from "../ContextMenu";
import { EntryPlus } from "../EntryVisuals";
import { journalArt } from "../JournalCanvas";
import { McText } from "../mcText";
import { editorArtwork, useReleaseArt } from "../releaseArt";
import { ResourceArt } from "../ResourcePicker";
import { lastSpread, listed, newText, spreadsOf, useGuideView, type GuidePlace } from "./place";

export function GuideIcon({ id }: { id: string }) {
  const release = useReleaseArt();
  const urls = useEditor(state => state.iconUrls), uploaded = useEditor(state => state.uploadedIconIds);
  return <ResourceArt icon={editorArtwork(id, urls, release, uploaded)} label={id} />;
}

type Shared = { guide: Guide; lang: LangPack; locale: SiteLocale; live: boolean };

/**
 * The field that takes the place of a text. It is laid out twice as large and drawn at half the size,
 * because phones zoom in on a field whose letters are smaller than 16 pixels.
 */
function WritingField({ own, hint, lines, className = "", onDone }: { own: string; hint: string; lines: boolean; className?: string; onDone: (text: string) => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const grow = () => {
    const input = field.current;
    if (!input) return;
    input.style.height = "0";
    input.style.height = input.scrollHeight + "px";
    input.parentElement!.style.height = input.scrollHeight / 2 + "px";
  };
  useLayoutEffect(() => {
    grow();
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, []);
  return <div className={"guide-writing " + className}><textarea ref={field} rows={1} defaultValue={own} placeholder={hint} aria-label={hint} onChange={grow}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Escape") { event.currentTarget.value = own; event.currentTarget.blur(); }
      if (event.key === "Enter" && !lines) { event.preventDefault(); event.currentTarget.blur(); }
    }}
    onBlur={event => {
      const text = lines ? event.currentTarget.value.trimEnd() : event.currentTarget.value.replace(/\s*\n\s*/g, " ").trim();
      const { editing, edit } = useGuideView.getState();
      if (text !== own) onDone(text);
      if (editing === useGuideView.getState().editing) edit();
    }} /></div>;
}

/** Lines break where the checks think they do. */
function Writing({ lang, locale, live, textKey, className = "", lines = true, hint, standard = "", onOpen, onDone }: Omit<Shared, "guide"> & {
  textKey: string; className?: string; lines?: boolean; hint: string;
  /** Shown while the author has not written anything. */
  standard?: string; onOpen?: () => void; onDone?: (text: string) => void;
}) {
  const editing = useGuideView(state => live && state.editing === textKey);
  const value = resolveProjectText(lang, locale, textKey).value || standard;
  if (editing) return <WritingField own={lang[locale]?.[textKey] ?? ""} hint={value || hint} lines={lines} className={className}
    onDone={onDone ?? (text => useEditor.getState().setLang(locale, textKey, text))} />;
  const shown = guideLines(value);
  const rows = shown.length ? shown.map((line, index) => <span key={index}>{line ? <McText text={line} /> : "\u00a0"}</span>) : live ? <span className="guide-empty">{hint}</span> : null;
  return live ? <button type="button" data-guide-text={textKey} className={"guide-text " + className} onClick={() => { onOpen?.(); useGuideView.getState().edit(textKey); }}>{rows}</button>
    : <span className={"guide-text " + className}>{rows}</span>;
}

/** The green plus of the quest editor. */
function Plus({ label, onClick }: { label: string; onClick: (event: MouseEvent<HTMLButtonElement>) => void }) {
  return <button type="button" className="guide-plus" aria-label={label} title={label} onClick={onClick}><EntryPlus /></button>;
}

function BookTitle({ textKey, ...shared }: Omit<Shared, "guide"> & { textKey: string }) {
  const wide = Object.keys(shared.lang).some(locale => guideTextWidth(resolveProjectText(shared.lang, locale, textKey).value) > GUIDE_WIDE_TITLE);
  return <div className="guide-title" data-wide={wide || undefined}><Writing {...shared} textKey={textKey} lines={false} hint={uiText("ui.guide.nameHint")} /><hr /></div>;
}

const box = (side: number): CSSProperties => ({ left: side ? book.right : book.left, top: book.top, width: book.page });
const game = (locale: string, key: keyof typeof gameText.en_US) => (gameText[locale as SiteLocale] ?? gameText.en_US)[key];

function Names({ guide, lang, locale, live, place, page }: Shared & { place: GuidePlace; page: number }) {
  const { category, items, contents, kind, pages } = listed(guide, place);
  const { open, edit } = useGuideView();
  const name = (key: string) => resolveProjectText(lang, locale, key).value;
  const standard = game(locale, category ? "entries" : "contents");
  const headingKey = (category ?? guide).headingKey ?? "heading";
  const { siteLocale, editGuide } = useEditor(), locales = projectLocales(siteLocale, locale);
  const save = (next: { guide: Guide; lang: LangPack }) => editGuide(next.guide, next.lang);
  // The new page is open at once, with its name to be written first.
  const adding = {
    entry: { label: uiText("ui.guide.addEntry"), disabled: guide.entries.length >= GUIDE_LIMITS.entries, run: () => {
      const next = addEntry({ guide, lang }, locales, category!.id);
      save(next);
      open({ kind: "entry", id: next.id });
      edit(next.guide.entries.find(item => item.id === next.id)!.titleKey);
    } },
    category: { label: uiText("ui.guide.addCategory"), disabled: guide.categories.length >= GUIDE_LIMITS.categories, run: () => {
      const next = addCategory({ guide, lang }, locales);
      save(next);
      open({ kind: "category", id: next.id });
      edit(next.guide.categories.find(item => item.id === next.id)!.titleKey);
    } },
  };
  const choices = place.kind === "home" ? category ? [adding.entry, adding.category] : [adding.category] : [adding.entry];
  const plus = live && page === Math.max(0, pages.length - 1) && choices.some(item => !item.disabled) && <Plus label={choices.map(item => item.label).join(" / ")} onClick={({ currentTarget }) => {
    if (choices.length === 1) return choices[0].run();
    const { left, bottom } = currentTarget.getBoundingClientRect();
    openContextMenu(left, bottom + 2, choices);
  }} />;
  // Among icons the plus takes the next cell: behind the last icon, or in the middle of a new row.
  const cells = plus && contents.style === "icons" ? contentsPages([...items, undefined], contents)[page] : undefined;
  const inCell = !!cells?.flat().includes(undefined);
  const rows: (typeof items[number] | undefined)[][] = (inCell ? cells : pages[page]) ?? [];
  return <div className="guide-page guide-names" data-style={contents.style} style={box(page % 2 ? 0 : 1)}>
    <Writing {...{ lang, locale, live }} textKey={headingKey} className="guide-heading guide-centred" lines={false} hint={standard} standard={standard} onDone={text => save(setHeading({ guide, lang }, category?.id, locale, text))} /><hr />
    {rows.map((row, index) => <div key={index}>{row.map(item => {
      if (!item) return <span key="plus">{plus}</span>;
      const inside = <><GuideIcon id={item.icon} />{contents.style === "list" && <span><McText text={name(item.titleKey)} /></span>}</>;
      return live ? <button key={item.id} type="button" title={name(item.titleKey)} aria-label={name(item.titleKey)} onClick={() => open({ kind, id: item.id })}>{inside}</button> : <span key={item.id}>{inside}</span>;
    })}</div>)}
    {!inCell && plus}
  </div>;
}

function Contents({ place, ...shared }: Shared & { place: GuidePlace }) {
  const { guide, locale, live, lang } = shared;
  if (place.spread) return <>{[place.spread * 2 - 1, place.spread * 2].map(page => page < listed(guide, place).pages.length && <Names key={page} {...shared} place={place} page={page} />)}</>;
  const category = place.kind === "category" ? guide.categories.find(item => item.id === place.id)! : undefined;
  const topic = category ?? guide;
  const count = category ? guide.entries.filter(entry => entry.categoryId === category.id).length : guide.entries.length;
  const over = live ? guideLines(resolveProjectText(lang, locale, topic.introKey).value).length - book.introLines : 0;
  return <>
    <div className="guide-page guide-intro" style={box(0)}>
      <BookTitle {...{ lang, locale, live }} textKey={topic.titleKey} />
      <Writing {...{ lang, locale, live }} textKey={topic.introKey} hint={uiText("ui.guide.introHint")} />
      {over > 0 && <p className="guide-cut">{dictionaryText("ui.guide.over", { n: over })}</p>}
      <div className="guide-progress"><span>{game(locale, category ? "category_progress" : "progress")}</span><span>0 / {count}</span><img src={publicUrl("skin/vanilla/guide_bar.png")} alt="" /></div>
    </div>
    <Names {...shared} place={place} page={0} />
  </>;
}

function Reading({ place, ...shared }: Shared & { place: GuidePlace }) {
  const { guide, lang, locale, live } = shared;
  const { editing, choose, edit, open } = useGuideView(), editGuide = useEditor(state => state.editGuide);
  const entry = guide.entries.find(item => item.id === place.id)!;
  return <>{[0, 1].map(side => {
    const page = place.spread * 2 + side, made = entry.pages[page];
    if (!made && (!live || page >= GUIDE_LIMITS.pages)) return null;
    const parts = made?.parts ?? [], { over } = made ? pageFit(entry, page, lang, locale) : { over: 0 };
    const writeNew = () => edit(newText(page));
    const addMenu = ({ currentTarget }: MouseEvent<HTMLButtonElement>) => {
      const { left, bottom } = currentTarget.getBoundingClientRect();
      openContextMenu(left, bottom + 2, [{ label: uiText("ui.guide.text"), run: writeNew },
        { label: uiText("ui.guide.line"), run: () => editGuide(addPart(guide, entry.id, page, "line").guide) }]);
    };
    const lineMenu = (event: MouseEvent, index: number) => {
      const swap = (to: number) => () => editGuide(changeParts(guide, entry.id, page, list => list.map((item, i) => i === index ? list[to] : i === to ? list[index] : item)));
      openContextMenu(event.clientX, event.clientY, [{ label: uiText("ui.moveUp"), disabled: !index, run: swap(index - 1) },
        { label: uiText("ui.moveDown"), disabled: index === parts.length - 1, run: swap(index + 1) },
        { label: uiText("ui.delete"), run: () => { editGuide(changeParts(guide, entry.id, page, list => list.filter((_, i) => i !== index))); choose(); } }]);
    };
    return <div key={page} className="guide-page guide-reading" data-over={over > 0 || undefined} data-guide-page={live ? page : undefined} style={box(side)}>
      {!page && <BookTitle {...{ lang, locale, live }} textKey={entry.titleKey} />}
      {parts.map((item: GuidePart, index) => item.kind === "line"
        ? live ? <button key={index} type="button" className="guide-line" aria-label={uiText("ui.guide.line")} onClick={event => { choose({ page, index }); lineMenu(event, index); }}><hr /></button> : <span key={index} className="guide-line"><hr /></span>
        : <Writing key={item.textKey} {...{ lang, locale, live }} textKey={item.textKey} className={item.align ? "guide-centred" : ""} hint={uiText("ui.guide.textHint")} onOpen={() => choose({ page, index })}
          onDone={text => {
            const elsewhere = Object.entries(lang).some(([other, strings]) => other !== locale && strings[item.textKey]?.trim());
            const only = entry.pages.length === 1 && parts.length === 1;
            if (text.trim() || elsewhere || only) useEditor.getState().setLang(locale, item.textKey, text);
            else { editGuide(dropText(guide, entry.id, item.textKey)); choose(); }
          }} />)}
      {live && (editing === newText(page) ? <WritingField own="" hint={uiText("ui.guide.textHint")} lines onDone={text => {
        if (!text.trim()) return;
        const next = addText({ guide, lang }, entry.id, page, locale, text);
        editGuide(next.guide, next.lang);
        choose({ page, index: parts.length });
      }} /> : <>
        {!parts.length && <button type="button" className="guide-text" data-guide-new={page} onClick={writeNew}><span className="guide-empty">{uiText("ui.guide.textHint")}</span></button>}
        {!over && parts.length < GUIDE_LIMITS.parts && !parts.some(item => item.kind === "text" && item.textKey === editing) && <Plus label={uiText("ui.guide.add")} onClick={addMenu} />}
      </>)}
      {live && over > 0 && <button type="button" className="guide-move" data-side={side} onClick={() => {
        const next = moveOverflow({ guide, lang }, entry.id, page, locale);
        if (next.guide === guide) return;
        editGuide(next.guide, next.lang);
        open({ ...place, spread: Math.floor((page + 1) / 2) });
      }}>{dictionaryText("ui.guide.over", { n: over })}<br />{uiText("ui.guide.moveOver")}</button>}
    </div>;
  })}</>;
}

/** Two pages as the game shows them, one pixel for one GUI pixel. `live`: the author can press and write. */
export function GuideSpread({ place, live = false, ...shared }: Omit<Shared, "live"> & { place: GuidePlace; live?: boolean }) {
  const { guide } = shared, { open } = useGuideView();
  const last = live ? lastSpread(guide, place) : spreadsOf(guide, place) - 1, written = spreadsOf(guide, place) - 1;
  const back = (): Parameters<typeof open>[0] => {
    const entry = place.kind === "entry" && guide.entries.find(item => item.id === place.id);
    const to: GuidePlace = entry && !onlyCategory(guide) ? { kind: "category", id: entry.categoryId, spread: 0 } : { kind: "home", spread: 0 };
    const page = listed(guide, to).pages.findIndex(rows => rows.flat().some(item => item.id === place.id));
    return { ...to, spread: contentsSpreads(Math.max(1, page + 1)) - 1 };
  };
  const arrow = (kind: "prev" | "next" | "back", to: () => Parameters<typeof open>[0], label = uiText("ui.guide." + kind)) => live
    ? <button type="button" className={"guide-arrow guide-" + kind} aria-label={label} title={label} onClick={() => open(to())}><img src={journalArt("pat_" + kind)} alt="" /></button>
    : <span className={"guide-arrow guide-" + kind}><img src={journalArt("pat_" + kind)} alt="" /></span>;
  return <div className="guide-book" style={{ width: book.width, height: book.height }} data-guide-place={live ? place.kind : undefined}>
    <img className="guide-cover" src={publicUrl("skin/vanilla/guide_book.png")} alt="" draggable={false} />
    {place.kind === "entry" ? <Reading {...shared} live={live} place={place} /> : <Contents {...shared} live={live} place={place} />}
    {place.spread > 0 && arrow("prev", () => ({ ...place, spread: place.spread - 1 }))}
    {place.spread < last && arrow("next", () => ({ ...place, spread: place.spread + 1 }), place.spread === written ? uiText("ui.guide.addPage") : undefined)}
    {place.kind !== "home" && arrow("back", back)}
  </div>;
}
