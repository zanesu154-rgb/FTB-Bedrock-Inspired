import { useLayoutEffect, useRef, useState } from "react";
import { GUIDE_BOOK, pageFit } from "../../guide/layout";
import type { Guide } from "../../guide/schema";
import { isProjectLocale, projectLabels, registered } from "../../i18n/registry";
import { uiText as dictionaryText } from "../../i18n/messages";
import { useEditor } from "../../store/editorStore";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { uiText } from "../../ui/siteLanguage";
import { GuideBlockDialog } from "./GuideBlocks";
import { GuideSpread } from "./GuideSpread";
import { spreadsOf, useGuideView, validPlace } from "./place";

const THUMB = 0.3;

/** The open book and all its spreads. */
export function GuideCenter({ guide }: { guide: Guide }) {
  const { lang, locale, setLocale, config: { stations } } = useEditor();
  const view = useGuideView(), place = validPlace(guide, view.place);
  const stage = useRef<HTMLDivElement>(null), [{ scale, left, top }, setView] = useState({ scale: 1, left: 0, top: 0 });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const fit = Math.min(width / GUIDE_BOOK.width, height / GUIDE_BOOK.height, 4);
      // Every pixel of the book takes the same whole number of pixels of the screen, or lines would differ in thickness.
      const size = Math.max(1, Math.floor(fit * devicePixelRatio)) / devicePixelRatio;
      const whole = (space: number) => Math.max(0, Math.floor(space / 2 * devicePixelRatio) / devicePixelRatio);
      setView({ scale: size, left: whole(width - GUIDE_BOOK.width * size), top: whole(height - GUIDE_BOOK.height * size) });
    });
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);
  // An empty spread is listed only while it is open.
  const spreads = Math.max(spreadsOf(guide, place), place.spread + 1), entry = guide.entries.find(item => item.id === place.id);
  return <main className="canvas-col guide-center">
    <div className="canvas-tools">
      <label className="preview-locale"><span>{uiText("ui.previewLanguage")}</span><MiddleSelect className="locale-picker" aria-label={uiText("ui.previewLanguage")} value={locale}
        onChange={event => { if (isProjectLocale(event.target.value)) setLocale(event.target.value); }}>
        {registered.filter(row => row.published || Object.hasOwn(lang, row.id)).map(row => <option key={row.id} value={row.id}>{projectLabels[row.id]}</option>)}
      </MiddleSelect></label>
    </div>
    <div className="guide-stage" ref={stage}>
      <div style={{ width: GUIDE_BOOK.width * scale, height: GUIDE_BOOK.height * scale, margin: `${top}px 0 0 ${left}px` }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}><GuideSpread guide={guide} lang={lang} locale={locale} place={place} live /></div>
      </div>
    </div>
    <nav className="guide-strip" aria-label={uiText("ui.guide.pages")}>
      {Array.from({ length: spreads }, (_, spread) => {
        const first = spread * 2 + 1, both = entry && (first < entry.pages.length || first > entry.pages.length);
        const over = entry && [first - 1, first].some(page => entry.pages[page] && pageFit(entry, page, lang, locale, stations).over);
        const label = entry && !both ? String(first) : `${first}–${first + 1}`;
        return <button key={spread} type="button" aria-current={spread === place.spread || undefined} data-over={over || undefined} aria-label={dictionaryText("ui.guide.pageN", { n: label })} onClick={() => view.open({ ...place, spread })}>
          <span className="guide-thumb" style={{ width: GUIDE_BOOK.width * THUMB, height: GUIDE_BOOK.cover * THUMB }} aria-hidden="true"><span style={{ transform: `scale(${THUMB})` }}><GuideSpread guide={guide} lang={lang} locale={locale} place={{ ...place, spread }} /></span></span>
          {label}
        </button>;
      })}
    </nav>
    <GuideBlockDialog guide={guide} />
  </main>;
}
