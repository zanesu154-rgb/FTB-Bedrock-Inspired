import { useLayoutEffect, useRef, useState } from "react";
import { addPage, addPart, moveOverflow } from "../../guide/edit";
import { GUIDE_BOOK, pageFit } from "../../guide/layout";
import { GUIDE_LIMITS, type Guide } from "../../guide/schema";
import { isProjectLocale, projectLabels, registered } from "../../i18n/registry";
import { uiText as dictionaryText } from "../../i18n/messages";
import { useEditor } from "../../store/editorStore";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { uiText } from "../../ui/siteLanguage";
import { GuideSpread } from "./GuideSpread";
import { spreadsOf, useGuideView, validPlace } from "./place";

const THUMB = 0.3;

/** The open book, what can be added to its pages, and all its spreads. */
export function GuideCenter({ guide }: { guide: Guide }) {
  const { lang, locale, setLocale, editGuide } = useEditor();
  const view = useGuideView(), place = validPlace(guide, view.place);
  const stage = useRef<HTMLDivElement>(null), [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const fit = Math.min(width / GUIDE_BOOK.width, height / GUIDE_BOOK.height, 4);
      // Whole steps keep the pixels of the font even. Small screens use what they have.
      setScale(fit >= 1 ? Math.floor(fit * 2) / 2 : Math.max(fit, 0.5));
    });
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);
  const spreads = spreadsOf(guide, place), entry = guide.entries.find(item => item.id === place.id);
  const add = (page: number, kind: "text" | "line") => {
    const { guide: next, part } = addPart(guide, entry!.id, page, kind);
    editGuide(next);
    view.choose({ page, index: entry!.pages[page].parts.length });
    if (part.kind === "text") view.edit(part.textKey);
  };
  const tools = (page: number) => {
    if (!entry) return null;
    const parts = entry.pages[page]?.parts;
    if (!parts) return <div key={page}>{entry.pages.length < GUIDE_LIMITS.pages && <button type="button" className="ghost" onClick={() => editGuide(addPage(guide, entry.id, page))}>＋ {uiText("ui.guide.addPage")}</button>}</div>;
    const { over } = pageFit(entry, page, lang, locale), full = parts.length >= GUIDE_LIMITS.parts;
    return <div key={page} data-guide-tools={page}>
      <span>{dictionaryText("ui.guide.pageN", { n: page + 1 })}</span>
      <button type="button" className="ghost" disabled={full} onClick={() => add(page, "text")}>＋ {uiText("ui.guide.text")}</button>
      <button type="button" className="ghost" disabled={full} onClick={() => add(page, "line")}>＋ {uiText("ui.guide.line")}</button>
      {over > 0 && <p className="guide-over" role="status">{dictionaryText("ui.guide.over", { n: over })} <button type="button" className="ghost" onClick={() => {
        const next = moveOverflow({ guide, lang }, entry.id, page, locale);
        if (next.guide === guide) return;
        editGuide(next.guide, next.lang);
        view.open({ ...place, spread: Math.floor((page + 1) / 2) });
      }}>{uiText("ui.guide.moveOver")}</button></p>}
    </div>;
  };
  return <main className="canvas-col guide-center">
    <div className="canvas-tools">
      <label className="preview-locale"><span>{uiText("ui.previewLanguage")}</span><MiddleSelect className="locale-picker" aria-label={uiText("ui.previewLanguage")} value={locale}
        onChange={event => { if (isProjectLocale(event.target.value)) setLocale(event.target.value); }}>
        {registered.filter(row => row.published || Object.hasOwn(lang, row.id)).map(row => <option key={row.id} value={row.id}>{projectLabels[row.id]}</option>)}
      </MiddleSelect></label>
    </div>
    <div className="guide-stage" ref={stage}>
      <div style={{ width: GUIDE_BOOK.width * scale, height: GUIDE_BOOK.height * scale }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}><GuideSpread guide={guide} lang={lang} locale={locale} place={place} live /></div>
      </div>
    </div>
    {entry && <div className="guide-page-tools">{[place.spread * 2, place.spread * 2 + 1].map(tools)}</div>}
    <nav className="guide-strip" aria-label={uiText("ui.guide.pages")}>
      {Array.from({ length: spreads }, (_, spread) => {
        const first = spread * 2 + 1, both = entry && first < entry.pages.length;
        const over = entry && [first - 1, first].some(page => entry.pages[page] && pageFit(entry, page, lang, locale).over);
        const label = entry && !both ? String(first) : `${first}–${first + 1}`;
        return <button key={spread} type="button" aria-current={spread === place.spread || undefined} data-over={over || undefined} aria-label={dictionaryText("ui.guide.pageN", { n: label })} onClick={() => view.open({ ...place, spread })}>
          <span className="guide-thumb" style={{ width: GUIDE_BOOK.width * THUMB, height: GUIDE_BOOK.cover * THUMB }} aria-hidden="true"><span style={{ transform: `scale(${THUMB})` }}><GuideSpread guide={guide} lang={lang} locale={locale} place={{ ...place, spread }} /></span></span>
          {label}
        </button>;
      })}
    </nav>
  </main>;
}
