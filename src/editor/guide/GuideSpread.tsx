import { useEffect, useRef, type CSSProperties } from "react";
import { contentsSpreads, guideLines, GUIDE_BOOK as book, GUIDE_WIDE_TITLE, onlyCategory, pageFit } from "../../guide/layout";
import type { Guide, GuidePart } from "../../guide/schema";
import gameText from "../../guide/gameText.json";
import { textWidth } from "../../export/tooltipText";
import type { SiteLocale } from "../../i18n/registry";
import type { LangPack } from "../../schema/lang";
import { resolveProjectText } from "../../schema/projectText";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { journalArt } from "../JournalCanvas";
import { McText } from "../mcText";
import { editorArtwork, useReleaseArt } from "../releaseArt";
import { ResourceArt } from "../ResourcePicker";
import { listed, spreadsOf, useGuideView, type GuidePlace } from "./place";

export function GuideIcon({ id }: { id: string }) {
  const release = useReleaseArt();
  const urls = useEditor(state => state.iconUrls), uploaded = useEditor(state => state.uploadedIconIds);
  return <ResourceArt icon={editorArtwork(id, urls, release, uploaded)} label={id} />;
}

type Shared = { guide: Guide; lang: LangPack; locale: SiteLocale; live: boolean };

/** Lines break where the checks think they do. While it is written, the field takes the place of the text. */
function Writing({ lang, locale, live, textKey, className = "", lines = true, hint, onOpen }: Omit<Shared, "guide"> & {
  textKey: string; className?: string; lines?: boolean; hint: string; onOpen?: () => void;
}) {
  const editing = useGuideView(state => live && state.editing === textKey);
  const { value } = resolveProjectText(lang, locale, textKey);
  const field = useRef<HTMLTextAreaElement>(null);
  const grow = () => { if (field.current) { field.current.style.height = "0"; field.current.style.height = field.current.scrollHeight + "px"; } };
  useEffect(() => { if (editing) { grow(); field.current?.focus({ preventScroll: true }); field.current?.select(); } }, [editing]);
  if (editing) {
    const own = lang[locale]?.[textKey] ?? "";
    return <textarea ref={field} className={"guide-writing " + className} rows={1} defaultValue={own} placeholder={value || hint} aria-label={hint} onChange={grow}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") { event.currentTarget.value = own; event.currentTarget.blur(); }
        if (event.key === "Enter" && !lines) { event.preventDefault(); event.currentTarget.blur(); }
      }}
      onBlur={event => {
        const text = lines ? event.currentTarget.value : event.currentTarget.value.replace(/\s*\n\s*/g, " ").trim();
        if (text !== own) useEditor.getState().setLang(locale, textKey, text);
        if (useGuideView.getState().editing === textKey) useGuideView.getState().edit();
      }} />;
  }
  const shown = guideLines(value);
  const rows = shown.length ? shown.map((line, index) => <span key={index}>{line ? <McText text={line} /> : "\u00a0"}</span>) : live ? <span className="guide-empty">{hint}</span> : null;
  return live ? <button type="button" data-guide-text={textKey} className={"guide-text " + className} onClick={event => { event.stopPropagation(); onOpen?.(); useGuideView.getState().edit(textKey); }}>{rows}</button>
    : <span className={"guide-text " + className}>{rows}</span>;
}

function BookTitle({ textKey, ...shared }: Omit<Shared, "guide"> & { textKey: string }) {
  const wide = Object.keys(shared.lang).some(locale => textWidth(resolveProjectText(shared.lang, locale, textKey).value) > GUIDE_WIDE_TITLE);
  return <div className="guide-title" data-wide={wide || undefined}><Writing {...shared} textKey={textKey} lines={false} hint={uiText("ui.guide.nameHint")} /><hr /></div>;
}

const box = (side: number): CSSProperties => ({ left: side ? book.right : book.left, top: book.top, width: book.page });
const game = (locale: string, key: keyof typeof gameText.en_US) => (gameText[locale as SiteLocale] ?? gameText.en_US)[key];

function Names({ guide, lang, locale, live, place, page }: Shared & { place: GuidePlace; page: number }) {
  const { category, contents, kind, pages } = listed(guide, place);
  const open = useGuideView(state => state.open);
  const name = (key: string) => resolveProjectText(lang, locale, key).value;
  return <div className="guide-page guide-names" data-style={contents.style} style={box(page % 2 ? 0 : 1)}>
    <p>{game(locale, category ? "entries" : "contents")}</p><hr />
    {pages[page]?.map((row, index) => <div key={index}>{row.map(item => {
      const inside = <><GuideIcon id={item.icon} />{contents.style === "list" && <span><McText text={name(item.titleKey)} /></span>}</>;
      return live ? <button key={item.id} type="button" title={name(item.titleKey)} aria-label={name(item.titleKey)} onClick={() => open({ kind, id: item.id })}>{inside}</button> : <span key={item.id}>{inside}</span>;
    })}</div>)}
  </div>;
}

function Contents({ place, ...shared }: Shared & { place: GuidePlace }) {
  const { guide, locale, live, lang } = shared;
  if (place.spread) return <>{[place.spread * 2 - 1, place.spread * 2].map(page => page < listed(guide, place).pages.length && <Names key={page} {...shared} place={place} page={page} />)}</>;
  const category = place.kind === "category" ? guide.categories.find(item => item.id === place.id)! : undefined;
  const topic = category ?? guide;
  const count = category ? guide.entries.filter(entry => entry.categoryId === category.id).length : guide.entries.length;
  return <>
    <div className="guide-page guide-intro" style={box(0)}>
      <BookTitle {...{ lang, locale, live }} textKey={topic.titleKey} />
      <Writing {...{ lang, locale, live }} textKey={topic.introKey} hint={uiText("ui.guide.introHint")} />
      <div className="guide-progress"><span>{game(locale, category ? "category_progress" : "progress")}</span><span>0 / {count}</span><i /></div>
    </div>
    <Names {...shared} place={place} page={0} />
  </>;
}

function Reading({ place, ...shared }: Shared & { place: GuidePlace }) {
  const { guide, lang, locale, live } = shared;
  const { part, choose } = useGuideView();
  const entry = guide.entries.find(item => item.id === place.id)!;
  return <>{[0, 1].map(side => {
    const page = place.spread * 2 + side, parts = entry.pages[page]?.parts;
    if (!parts) return null;
    const { over } = pageFit(entry, page, lang, locale);
    return <div key={page} className="guide-page guide-reading" data-over={over > 0 || undefined} data-guide-page={live ? page : undefined} style={box(side)}>
      {!page && <BookTitle {...{ lang, locale, live }} textKey={entry.titleKey} />}
      {parts.map((item: GuidePart, index) => {
        const chosen = live && part?.page === page && part.index === index || undefined, pick = () => choose({ page, index });
        return item.kind === "line" ? live ? <button key={index} type="button" className="guide-line" data-chosen={chosen} aria-label={uiText("ui.guide.line")} onClick={pick}><hr /></button> : <span key={index} className="guide-line"><hr /></span>
          : <div key={item.textKey} data-chosen={chosen}><Writing {...{ lang, locale, live }} textKey={item.textKey} className={item.align ? "guide-centred" : ""} hint={uiText("ui.guide.textHint")} onOpen={pick} /></div>;
      })}
    </div>;
  })}</>;
}

/** Two pages as the game shows them, one pixel for one GUI pixel. `live`: the author can press and write. */
export function GuideSpread({ place, live = false, ...shared }: Omit<Shared, "live"> & { place: GuidePlace; live?: boolean }) {
  const { guide } = shared, { open } = useGuideView();
  const last = spreadsOf(guide, place) - 1;
  const back = (): Parameters<typeof open>[0] => {
    const entry = place.kind === "entry" && guide.entries.find(item => item.id === place.id);
    const to: GuidePlace = entry && !onlyCategory(guide) ? { kind: "category", id: entry.categoryId, spread: 0 } : { kind: "home", spread: 0 };
    const page = listed(guide, to).pages.findIndex(rows => rows.flat().some(item => item.id === place.id));
    return { ...to, spread: contentsSpreads(Math.max(1, page + 1)) - 1 };
  };
  const arrow = (kind: "prev" | "next" | "back", to: () => Parameters<typeof open>[0]) => live
    ? <button type="button" className={"guide-arrow guide-" + kind} aria-label={uiText("ui.guide." + kind)} title={uiText("ui.guide." + kind)} onClick={() => open(to())}><img src={journalArt("pat_" + kind)} alt="" /></button>
    : <span className={"guide-arrow guide-" + kind}><img src={journalArt("pat_" + kind)} alt="" /></span>;
  return <div className="guide-book" style={{ width: book.width, height: book.height }} data-guide-place={live ? place.kind : undefined}>
    <div className="guide-cover" style={{ height: book.cover }} />
    {place.kind === "entry" ? <Reading {...shared} live={live} place={place} /> : <Contents {...shared} live={live} place={place} />}
    {place.spread > 0 && arrow("prev", () => ({ ...place, spread: place.spread - 1 }))}
    {place.spread < last && arrow("next", () => ({ ...place, spread: place.spread + 1 }))}
    {place.kind !== "home" && arrow("back", back)}
  </div>;
}
