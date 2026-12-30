import { useState } from "react";
import { addPage, changeParts, copyPage, moveOverflow, movePage, patchCategory, patchEntry, removePage, sendEntry, setCaption, setHeading } from "../../guide/edit";
import { onlyCategory, pageFit } from "../../guide/layout";
import { GUIDE_LIMITS, iconRows, isBlock, type Guide, type GuideBlock, type GuideContents, type GuidePart } from "../../guide/schema";
import { structureIcon, type Structure } from "../../guide/structure";
import { uiText as dictionaryText } from "../../i18n/messages";
import { catalogLocale } from "../../i18n/registry";
import { resolveProjectText } from "../../schema/projectText";
import { useEditor } from "../../store/editorStore";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { uiText } from "../../ui/siteLanguage";
import { Field, projectField } from "../forms/Field";
import { stripFormatting } from "../mcText";
import { useReleaseArt } from "../releaseArt";
import { describeResource } from "../resourceCatalog";
import { ResourcePicker } from "../ResourcePicker";
import { useResourceNames } from "../useResourceNames";
import { useCellName } from "../RecipePicture";
import { partName } from "./GuideBlocks";
import { GuideIcon } from "./GuideSpread";
import { StructureEditor } from "./StructureEditor";
import { useGuideView, validPlace } from "./place";

function TextField({ label, textKey, multiline }: { label: string; textKey: string; multiline?: boolean }) {
  const { lang, locale, setLang } = useEditor();
  return <Field key={`${locale}-${textKey}`} label={label} multiline={multiline} {...projectField(lang, locale, textKey)} onCommit={value => setLang(locale, textKey, value)} />;
}

function IconChoice({ id, onChange }: { id: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const { lang, itemNames, iconUrls, uploadedIconIds, locale } = useEditor();
  const release = useReleaseArt(), lookup = useResourceNames(locale);
  const entry = describeResource("item", id, { locale, lang, itemNames }, iconUrls, release, uploadedIconIds);
  return <div className="field">{uiText("ui.icon")}
    <button type="button" className="content-field guide-icon-choice" onClick={() => setOpen(true)}><GuideIcon id={id} /><span>{lookup("item", id, entry[catalogLocale(locale)])}</span></button>
    {open && <ResourcePicker target={{ kind: "item", id }} onClose={() => setOpen(false)} onCommit={value => { onChange(value); setOpen(false); }} />}
  </div>;
}

/** Icons without names, as many in each row as the author likes, or one name below the other. */
function ContentsStyle({ contents, count, onChange }: { contents: GuideContents; count: number; onChange: (contents: GuideContents) => void }) {
  const rows = contents.style === "icons" ? iconRows(count, contents.rows) : [];
  return <fieldset className="guide-contents-style"><legend>{uiText("ui.guide.contentsStyle")}</legend>
    <div className="segments">{(["icons", "list"] as const).map(style => <button key={style} type="button" aria-pressed={contents.style === style}
      onClick={() => { if (style !== contents.style) onChange({ style }); }}>{uiText("ui.guide.style." + style)}</button>)}</div>
    {contents.style === "icons" && <>
      <small className="field-hint">{uiText("ui.guide.rowsHint")}</small>
      <div className="guide-rows">{rows.map((_, row) => <label key={row}>{dictionaryText("ui.guide.row", { n: row + 1 })}
        <MiddleSelect value={contents.rows?.[row] ?? GUIDE_LIMITS.freeRowIcons} onChange={event => {
          // The rows above keep what they show now.
          const next = Array.from({ length: Math.max(row + 1, contents.rows?.length ?? 0) }, (_, i) => contents.rows?.[i] ?? GUIDE_LIMITS.freeRowIcons);
          next[row] = Number(event.target.value);
          onChange({ style: "icons", rows: next });
        }}>{Array.from({ length: GUIDE_LIMITS.rowIcons }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</MiddleSelect></label>)}</div>
      {contents.rows && <button type="button" className="ghost" onClick={() => onChange({ style: "icons" })}>{uiText("ui.guide.rowsReset")}</button>}
    </>}
  </fieldset>;
}

const plain = (text: string) => stripFormatting(text).replace(/\s+/g, " ").trim();
function BlockName({ part }: { part: GuideBlock }) {
  const { lang, locale } = useEditor(), cellName = useCellName();
  const about = part.kind !== "recipe" ? part.textKey && plain(resolveProjectText(lang, locale, part.textKey).value) : part.recipe.output && cellName(part.recipe.output);
  return <>{partName(part)}{about && " · " + about}</>;
}

/** Moving it is one step to undo. */
function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const [moved, move] = useState<number>(), done = () => {
    if (moved !== undefined && moved !== value) onChange(moved);
    move(undefined);
  };
  return <label className="field">{label} {moved ?? value}<input type="range" min={min} max={max} value={moved ?? value} onChange={event => move(Number(event.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} /></label>;
}
/** How large a picture stands on the page. The shape is that of the file. */
function PictureWidth({ part, onChange }: { part: Extract<GuidePart, { kind: "image" }>; onChange: (size: { width: number; height: number }) => void }) {
  const size = useEditor(state => state.backgroundSizes[part.assetId]) ?? [part.width, part.height], shape = size[1] / size[0];
  return <Slider label={uiText("ui.width")} value={part.width} min={8} max={Math.max(8, Math.min(GUIDE_LIMITS.imageWidth, Math.floor(GUIDE_LIMITS.imageHeight / shape)))}
    onChange={width => onChange({ width, height: Math.min(GUIDE_LIMITS.imageHeight, Math.max(1, Math.round(width * shape))) })} />;
}
/** Smaller blocks, down from the size that just fits the page. */
function StructureScale({ part, onChange }: { part: Structure; onChange: (part: Structure) => void }) {
  const { iconSize, ...whole } = part, [least] = GUIDE_LIMITS.iconSizes, most = structureIcon(whole);
  return most > least && <Slider label={uiText("ui.guide.structure.scale")} value={Math.min(most, iconSize ?? most)} min={least} max={most} onChange={value => onChange(value < most ? { ...whole, iconSize: value } : whole)} />;
}

function PageCard({ guide, id, page }: { guide: Guide; id: string; page: number }) {
  const { lang, locale, editGuide, config: { stations } } = useEditor();
  const { part: chosen, choose, open, openBlock } = useGuideView();
  const entry = guide.entries.find(item => item.id === id)!, { parts } = entry.pages[page], count = entry.pages.length;
  const fit = pageFit(entry, page, lang, locale, stations), full = count >= GUIDE_LIMITS.pages;
  const show = (target: number) => open({ kind: "entry", id, spread: Math.floor(target / 2) });
  const change = (next: (parts: GuidePart[]) => GuidePart[]) => editGuide(changeParts(guide, id, page, next));
  const swap = (from: number, to: number) => { change(list => list.map((item, i) => i === from ? list[to] : i === to ? list[from] : item)); choose({ page, index: to }); };
  const current = chosen?.page === page ? parts[chosen.index] : undefined;
  return <section className="guide-card" data-guide-card={page}>
    <header><strong>{dictionaryText("ui.guide.pageN", { n: page + 1 })}</strong>
      <button type="button" className="ghost" disabled={!page} aria-label={uiText("ui.guide.pageEarlier")} title={uiText("ui.guide.pageEarlier")} onClick={() => { editGuide(movePage(guide, id, page, page - 1)); show(page - 1); }}>←</button>
      <button type="button" className="ghost" disabled={page === count - 1} aria-label={uiText("ui.guide.pageLater")} title={uiText("ui.guide.pageLater")} onClick={() => { editGuide(movePage(guide, id, page, page + 1)); show(page + 1); }}>→</button>
      <button type="button" className="ghost" disabled={full} onClick={() => { editGuide(addPage(guide, id, page + 1)); show(page + 1); }}>{uiText("ui.guide.insertPage")}</button>
      <button type="button" className="ghost" disabled={full} onClick={() => { const next = copyPage({ guide, lang }, id, page); editGuide(next.guide, next.lang); show(page + 1); }}>{uiText("ui.copy")}</button>
      <button type="button" className="ghost" disabled={count === 1 && !parts.length} onClick={() => { editGuide(removePage(guide, id, page)); choose(); }}>{uiText("ui.delete")}</button>
    </header>
    {parts.map((item, index) => <div key={index} className="guide-part" data-chosen={current === item || undefined} data-over={fit.from !== undefined && index >= fit.from || undefined}>
      <button type="button" aria-pressed={current === item} onClick={() => choose({ page, index })}>{item.kind === "line" ? "— " + partName(item)
        : isBlock(item) ? <BlockName part={item} /> : plain(resolveProjectText(lang, locale, item.textKey).value) || uiText("ui.guide.textHint")}</button>
      <button type="button" className="ghost" disabled={!index} aria-label={uiText("ui.moveUp")} title={uiText("ui.moveUp")} onClick={() => swap(index, index - 1)}>↑</button>
      <button type="button" className="ghost" disabled={index === parts.length - 1} aria-label={uiText("ui.moveDown")} title={uiText("ui.moveDown")} onClick={() => swap(index, index + 1)}>↓</button>
      <button type="button" className="ghost" aria-label={uiText("ui.delete")} title={uiText("ui.delete")} onClick={() => { change(list => list.filter((_, i) => i !== index)); choose(); }}>✕</button>
    </div>)}
    {fit.over > 0 && <p className="guide-over" role="status">{dictionaryText("ui.guide.over", { n: fit.over })} <button type="button" className="ghost" onClick={() => {
      const next = moveOverflow({ guide, lang }, id, page, locale, stations);
      if (next.guide !== guide) { editGuide(next.guide, next.lang); show(page + 1); }
    }}>{uiText("ui.guide.moveOver")}</button></p>}
    {current?.kind === "text" && <div className="guide-chosen">
      <TextField label={uiText("ui.guide.text")} textKey={current.textKey} multiline />
      <div className="segments">{([undefined, "center"] as const).map(align => <button key={align ?? "left"} type="button" aria-pressed={current.align === align}
        onClick={() => change(list => list.map(item => item === current ? { kind: "text", textKey: current.textKey, ...(align ? { align } : {}) } : item))}>{uiText(align ? "ui.guide.centred" : "ui.guide.left")}</button>)}</div>
    </div>}
    {current && isBlock(current) && <div className="guide-chosen">
      {current.kind !== "structure" && <button type="button" className="ghost" onClick={() => openBlock({ kind: current.kind, page, index: chosen!.index })}>{uiText(current.kind === "image" ? "ui.guide.imageChange" : "ui.edit")}</button>}
      {current.kind === "image" && <PictureWidth key={current.assetId} part={current} onChange={size => change(list => list.map(item => item === current ? { ...current, ...size } : item))} />}
      {current.kind === "structure" && <StructureEditor key={`${id}-${page}-${chosen!.index}`} part={current} onChange={next => change(list => list.map(item => item === current ? next : item))} />}
      {current.kind === "structure" && <StructureScale part={current} onChange={next => change(list => list.map(item => item === current ? next : item))} />}
      {current.kind !== "recipe" && <Field key={`${locale}-${page}-${chosen!.index}`} label={uiText("ui.guide.caption")} multiline {...projectField(lang, locale, current.textKey ?? "")}
        onCommit={text => { const next = setCaption({ guide, lang }, id, page, chosen!.index, locale, text); editGuide(next.guide, next.lang); }} />}
    </div>}
  </section>;
}

/** What is selected in the tree or on the page. */
export function GuideSettings({ guide }: { guide: Guide }) {
  const { lang, locale, editGuide } = useEditor();
  const place = validPlace(guide, useGuideView(state => state.place)), only = onlyCategory(guide);
  const name = (key: string, id: string) => resolveProjectText(lang, locale, key).value || id;
  if (place.kind === "entry") {
    const entry = guide.entries.find(item => item.id === place.id)!;
    return <div className="guide-settings" key={entry.id}>
      <TextField label={uiText("ui.guide.entryName")} textKey={entry.titleKey} />
      <IconChoice id={entry.icon} onChange={icon => editGuide(patchEntry(guide, entry.id, { icon }))} />
      <label className="field">{uiText("ui.guide.category")}<MiddleSelect value={entry.categoryId} onChange={event => editGuide(sendEntry(guide, entry.id, event.target.value))}>
        {guide.categories.map(category => <option key={category.id} value={category.id}>{stripFormatting(name(category.titleKey, category.id))}</option>)}</MiddleSelect></label>
      {[place.spread * 2, place.spread * 2 + 1].map(page => page < entry.pages.length && <PageCard key={page} guide={guide} id={entry.id} page={page} />)}
    </div>;
  }
  const category = place.kind === "category" ? guide.categories.find(item => item.id === place.id)! : undefined;
  const topic = category ?? guide, shown = category ?? only;
  const count = shown ? guide.entries.filter(entry => entry.categoryId === shown.id).length : guide.categories.length;
  return <div className="guide-settings" key={category?.id ?? "home"}>
    <TextField label={uiText(category ? "ui.guide.categoryName" : "ui.guide.bookName")} textKey={topic.titleKey} />
    {category && <IconChoice id={category.icon} onChange={icon => editGuide(patchCategory(guide, category.id, { icon }))} />}
    <TextField label={uiText("ui.guide.intro")} textKey={topic.introKey} multiline />
    {only && <small className="field-hint">{uiText(category ? "ui.guide.onlyCategory" : "ui.guide.onlyHome")}</small>}
    <Field key={`${locale}-heading`} label={uiText("ui.guide.heading")} {...projectField(lang, locale, (shown ?? guide).headingKey ?? "heading")}
      onCommit={text => { const next = setHeading({ guide, lang }, shown?.id, locale, text); editGuide(next.guide, next.lang); }} />
    <ContentsStyle contents={(shown ?? guide).contents} count={count} onChange={contents => editGuide(shown ? patchCategory(guide, shown.id, { contents }) : { ...guide, contents })} />
  </div>;
}
