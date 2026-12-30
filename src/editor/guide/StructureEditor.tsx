import { useRef, useState, type PointerEvent } from "react";
import { readStructure } from "../../guide/mcstructure";
import { GUIDE_LIMITS } from "../../guide/schema";
import { cellOf, joins, painted, replaced, resized, turned, withLayer, withoutLayer } from "../../guide/structure";
import type { BlockGrid } from "../../schema/structureShape";
import { uiText as dictionaryText } from "../../i18n/messages";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { uiText } from "../../ui/siteLanguage";
import { useItemDescription } from "../RecipePicture";
import { ResourceArt, ResourcePicker } from "../ResourcePicker";

/** Builds a block picture layer by layer, seen from above. The lower right corner of the grid is the front of the picture. */
export function StructureEditor<T extends BlockGrid>({ part, onChange }: { part: T; onChange: (part: T) => void }) {
  const describe = useItemDescription();
  const [wantedLayer, setLayer] = useState(0), [chosen, setBrush] = useState<string | null | undefined>(), [picking, pick] = useState<"new" | "other">();
  /** What the finger has passed since it went down. It becomes one step to undo. */
  const stroke = useRef<{ places: Set<number>; id?: string }>(undefined), [draft, setDraft] = useState<T>();
  const file = useRef<HTMLInputElement>(null), [notes, setNotes] = useState<{ error?: true; text: string }[]>([]);
  const shown = draft ?? part, [width, height, depth] = part.size, layer = Math.min(wantedLayer, height - 1);
  // Null is the eraser. At first the brush holds the first block of the picture.
  const brush = chosen === undefined ? part.blockIds[0] : chosen ?? undefined;
  const palette = brush && !part.blockIds.includes(brush) ? [...part.blockIds, brush] : part.blockIds;
  const blockAt = (place: number) => shown.blockIds[shown.cells[place] - 1] as string | undefined;
  const name = (id: string) => describe(id).name;
  const art = (id: string) => <ResourceArt icon={describe(id).icon} entityId={id} label={name(id)} />;
  const start = (place: number) => {
    if (!brush && chosen !== null) return pick("new");
    // The same block once more takes it away.
    stroke.current = { places: new Set([place]), id: blockAt(place) === brush ? undefined : brush };
    setDraft(painted(part, [place], stroke.current.id));
  };
  const finish = () => {
    if (!stroke.current) return;
    onChange(painted(part, stroke.current.places, stroke.current.id));
    stroke.current = undefined;
    setDraft(undefined);
  };
  const under = (event: PointerEvent) => {
    const place = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-structure-cell]")?.dataset.structureCell;
    return place === undefined ? undefined : Number(place);
  };
  const row = (label: string, value: number, change: (size: number) => void) => <label>{label}<MiddleSelect value={value} onChange={event => change(Number(event.target.value))}>
    {Array.from({ length: GUIDE_LIMITS.structureSize }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</MiddleSelect></label>;
  const load = async (chosen?: File) => {
    if (!chosen) return;
    const found = readStructure(new Uint8Array(await chosen.arrayBuffer()));
    const names = (ids: string[]) => ids.map(name).join(uiText("validation.separator"));
    if ("code" in found) return setNotes([{ error: true, text: dictionaryText("ui.guide.structure.import." + found.code, { size: found.size?.join("×"), count: found.count, max: found.code === "size" ? GUIDE_LIMITS.structureSize : GUIDE_LIMITS.structureBlocks }) }]);
    const { size, blockIds, cells } = found.part;
    onChange({ ...part, iconSize: undefined, size, blockIds, cells });
    setLayer(0);
    setBrush(undefined);
    setNotes([...found.missing.length ? [{ text: dictionaryText("ui.guide.structure.import.missing", { names: names(found.missing) }) }] : [],
      ...found.otherwise.length ? [{ text: dictionaryText("ui.guide.structure.import.otherwise", { names: names(found.otherwise) }) }] : []]);
  };
  return <div className="guide-structure" data-structure-editor>
    <button type="button" className="recipe-from-list" onClick={() => file.current?.click()}>{uiText("ui.guide.structure.import")}</button>
    {/* No filter: phones would grey out a kind of file they do not know. */}
    <input ref={file} type="file" hidden data-structure-file onChange={event => { void load(event.target.files?.[0]); event.target.value = ""; }} />
    {notes.map(({ error, text }) => <small key={text} role={error ? "alert" : "status"} className={error ? "error" : "field-hint"}>{text}</small>)}
    <div className="guide-palette" role="group" aria-label={uiText("ui.guide.structure.blocks")}>
      {palette.map(id => <button key={id} type="button" data-structure-block={id} aria-pressed={brush === id} aria-label={name(id)} title={name(id)} onClick={() => setBrush(id)}>{art(id)}</button>)}
      <button type="button" data-structure-add disabled={part.blockIds.length >= GUIDE_LIMITS.structureBlocks} aria-label={uiText("ui.guide.structure.pick")} title={uiText("ui.guide.structure.pick")} onClick={() => pick("new")}>+</button>
      <button type="button" data-structure-eraser aria-pressed={chosen === null} onClick={() => setBrush(null)}>{uiText("ui.guide.structure.eraser")}</button>
    </div>
    {brush && <div className="guide-structure-row"><span>{name(brush)}</span>
      {part.blockIds.includes(brush) && <button type="button" className="ghost" onClick={() => pick("other")}>{uiText("ui.guide.structure.replace")}</button>}</div>}
    {brush && joins(brush) && <small className="field-hint" data-structure-joins>{uiText("ui.guide.structure.joins")}</small>}
    <div className="guide-structure-row">
      <button type="button" className="ghost" disabled={!layer} aria-label={uiText("ui.guide.structure.lower")} title={uiText("ui.guide.structure.lower")} onClick={() => setLayer(layer - 1)}>↓</button>
      <output data-structure-layer>{dictionaryText("ui.guide.structure.layer", { n: layer + 1, all: height })}</output>
      <button type="button" className="ghost" disabled={layer === height - 1} aria-label={uiText("ui.guide.structure.higher")} title={uiText("ui.guide.structure.higher")} onClick={() => setLayer(layer + 1)}>↑</button>
    </div>
    <div className="guide-structure-grid" style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 38px))` }}
      onPointerDown={event => {
        const place = under(event);
        if (event.button || stroke.current || place === undefined) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start(place);
      }}
      onPointerMove={event => {
        const place = stroke.current && under(event);
        if (place === undefined || stroke.current!.places.has(place)) return;
        stroke.current!.places.add(place);
        setDraft(painted(part, stroke.current!.places, stroke.current!.id));
      }}
      onPointerUp={finish} onPointerCancel={finish}>
      {Array.from({ length: width * depth }, (_, i) => {
        const place = cellOf(part.size, i % width, layer, Math.floor(i / width)), id = blockAt(place), below = layer ? blockAt(place - width * depth) : undefined;
        const label = dictionaryText("ui.guide.structure.cell", { x: i % width + 1, z: Math.floor(i / width) + 1 });
        return <button key={i} type="button" data-structure-cell={place} data-below={!id && below ? true : undefined} aria-label={id ? `${label} · ${name(id)}` : label} title={id && name(id)}
          onKeyDown={event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            start(place);
            finish();
          }}>{(id ?? below) && art((id ?? below)!)}</button>;
      })}
    </div>
    <small className="field-hint">{uiText("ui.guide.structure.hint")}</small>
    <div className="guide-structure-row">
      <button type="button" className="ghost" disabled={height >= GUIDE_LIMITS.structureSize} onClick={() => { onChange(withLayer(part, layer, false)); setLayer(layer + 1); }}>{uiText("ui.guide.structure.addLayer")}</button>
      <button type="button" className="ghost" disabled={height >= GUIDE_LIMITS.structureSize} onClick={() => { onChange(withLayer(part, layer, true)); setLayer(layer + 1); }}>{uiText("ui.guide.structure.copyLayer")}</button>
      <button type="button" className="ghost" disabled={height < 2} onClick={() => onChange(withoutLayer(part, layer))}>{uiText("ui.guide.structure.removeLayer")}</button>
    </div>
    <div className="guide-structure-row">
      {row(uiText("ui.guide.structure.width"), width, size => onChange(resized(part, size, depth)))}
      {row(uiText("ui.guide.structure.depth"), depth, size => onChange(resized(part, width, size)))}
      <button type="button" className="ghost" onClick={() => onChange(turned(part))}>{uiText("ui.guide.structure.turn")}</button>
    </div>
    {picking && <ResourcePicker target={{ kind: "item", id: picking === "other" ? brush! : "", restriction: "guide_block" }} onClose={() => pick(undefined)} onCommit={id => {
      if (picking === "other") onChange(replaced(part, brush!, id));
      setBrush(id);
      pick(undefined);
    }} />}
  </div>;
}
