import { transfer } from "../../whatsNew/transfers";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { useTransientError } from "../../ui/useSiteNotice";
import { useRef } from "react";
import { backgroundArea, canvasViewport, projectBook } from "../canvasFit";
import { pngSize } from "../nineSlice";
import {
  BG_DEFAULT_OPACITY, effectiveLayers, layerSource, layerPlacement, backgroundDigest, backgroundFileError,
} from "../../export/background";
import type { BackgroundLayer, BackgroundConfig, BackgroundFit, BackgroundScroll } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";

const FITS: { id: BackgroundFit; label: string }[] = [
  { id: "cover", label: "ui.cover" },
  { id: "stretch", label: "ui.stretch" },
  { id: "tile", label: "ui.tile" },
];
const SCROLLS: { id: BackgroundScroll; label: string }[] = [
  { id: "fixed", label: "ui.fixed" },
  { id: "scroll", label: "ui.scrollWithTheCanvas" },
];

type Scope = "book" | "chapter" | "page";
const titles = { book: "ui.questGraphBackground", chapter: "ui.chapterBackground", page: "ui.pageBackground" };

export function BookBackgroundCard() {
  return <LayerEditor scope="book" />;
}

export function ChapterBackgroundCard({ chapterId }: { chapterId: string; value?: BackgroundConfig | null }) {
  const journal = useEditor(state => state.skinId === "journal");
  if (journal) return null;
  return <LayerEditor scope="chapter" chapterId={chapterId} />;
}

export function PageBackgroundCard() {
  const journal = useEditor(state => state.skinId === "journal");
  if (journal) return null;
  return <LayerEditor scope="page" />;
}

function center(width: number, height: number) {
  const svg = document.querySelector<SVGSVGElement>(".quest-map-stage .quest-map-svg");
  const rect = svg?.parentElement?.getBoundingClientRect();
  const matrix = svg?.getScreenCTM();
  const point = rect && matrix
    ? new DOMPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).matrixTransform(matrix.inverse())
    : { x: width / 2, y: height / 2 };
  return { x: Math.round(point.x - width / 2), y: Math.round(point.y - height / 2), width, height };
}

type Placement = NonNullable<BackgroundLayer["placement"]>;

function resize(box: Placement, field: keyof Placement, value: number, ratio?: number) {
  const next = { ...box, [field]: value };
  if (ratio && field === "width") next.height = value / ratio;
  if (ratio && field === "height") next.width = value * ratio;
  return next;
}

function LayerNumber({ field, label, value, onCommit }: {
  field: string;
  label: string;
  value: number;
  onCommit: (value: number) => boolean;
}) {
  return <label className="field">
    {label}
    {/* Keep intermediate values like a lone minus sign in the input until commit. */}
    <input type="number" step="any" data-layer-field={field} key={value} defaultValue={value}
      onKeyDown={event => {
        if (event.key === "Escape") event.currentTarget.value = String(value);
        else if (event.key !== "Enter") return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.blur();
      }}
      onBlur={({ currentTarget: input }) => {
        const n = input.valueAsNumber;
        if (!Number.isFinite(n) || (n !== value && !onCommit(n))) input.value = String(value);
      }}
    />
  </label>;
}

function PlacementFields({ box, pixels, locked, onChange }: {
  box: Placement;
  pixels: readonly [number, number];
  locked: boolean;
  onChange: (placement: Placement) => void;
}) {
  const [width, height] = pixels;
  const commit = (next: Placement) => {
    if (!Object.values(next).every(Number.isFinite) || next.width <= 0 || next.height <= 0) return false;
    onChange(next);
    return true;
  };
  return <div className="grid grid-cols-2 gap-2">
    {(["x", "y", "width", "height"] as const).map(field =>
      <LayerNumber key={field} field={field} value={box[field]}
        label={field === "x" || field === "y" ? field.toUpperCase() : uiText("ui." + field)}
        onCommit={n => commit(resize(box, field, n, locked ? width / height : undefined))} />)}
    <LayerNumber field="scale" label={uiText("ui.layers.scale")} value={Number((box.width / width * 100).toFixed(4))}
      onCommit={n => commit({ ...box, width: width * (n / 100), height: height * (n / 100) })} />
    <button type="button" className="ghost self-end" data-layer-reset-size=""
      onClick={() => commit({ ...box, width, height })}>{uiText("ui.layers.resetSize")}</button>
  </div>;
}

function LayerEditor({ scope, chapterId }: { scope: Scope; chapterId?: string }) {
  const state = useEditor();
  const chapter = state.config.campaigns.find(c => c.id === state.campaignId)?.chapters.find(c => c.id === (chapterId ?? state.chapterId));
  const page = chapter?.pages.find(p => p.id === state.pageId);
  const [error, setError] = useTransientError();
  const picker = useRef<HTMLInputElement>(null);
  const replacing = useRef<string | undefined>(undefined);
  if (scope !== "book" && (!chapter || chapter.id !== state.chapterId || (scope === "page" && !page))) return null;
  const ownerChapter = scope === "book" ? undefined : chapter;
  const ownerPage = scope === "page" ? page : undefined;
  const source = layerSource(state.config, ownerChapter, ownerPage);
  const independent = source === scope;
  // Match draw order without mutating the page or its undo history.
  const layers = [...effectiveLayers(state.config, ownerChapter, ownerPage)]
    .sort((a, b) => Number(a.aboveGraph) - Number(b.aboveGraph));
  const selected = layers.find(layer => layer.id === state.activeLayer && scope === state.layerScope) ?? layers.at(-1);
  const select = (activeLayer?: string, backgroundUnlocked = false) =>
    useEditor.setState({ activeLayer, layerScope: scope, backgroundUnlocked });
  const unlocked = state.backgroundUnlocked && scope === state.layerScope;
  const save = (next?: BackgroundLayer[]) => state.setLayers(next, scope);
  const patch = (layer: BackgroundLayer, fields: Partial<BackgroundLayer>) => {
    save(layers.map(item => item === layer ? { ...item, ...fields } : item));
    if (fields.aboveGraph !== undefined) select(layer.id);
  };
  const move = (from: number, to: number) => {
    if (!layers[to] || !layers[from] || from === to) return;
    const next = [...layers];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, { ...item, aboveGraph: layers[to].aboveGraph });
    save(next);
    select(item.id);
  };
  const pick = (id?: string) => { replacing.current = id; picker.current?.click(); };
  const add = async (bytes: Uint8Array, fileName: string, replace?: string) => {
    const issue = backgroundFileError(bytes, state.siteLocale);
    if (issue) return setError(fileName + " · " + issue);
    const assetId = "img_" + (await backgroundDigest(bytes)).slice(0, 28);
    const [w, h] = pngSize(bytes);
    const id = replace ?? "l_" + crypto.randomUUID().replaceAll("-", "").slice(0, 28);
    const next = replace ? layers.map(item => {
      if (item.id !== id) return item;
      const box = item.placement;
      const placement = box && item.lockAspect !== false ? resize(box, "width", box.width, w / h) : box;
      return { ...item, assetId, fileName, placement };
    })
      : [...layers, { assetId, id, fileName, visible: true, aboveGraph: false, opacity: 1,
          fit: "original" as const, scroll: "scroll" as const, placement: center(w, h) }];
    const prospective = structuredClone(state.config);
    const targetChapter = prospective.campaigns.find(c => c.id === state.campaignId)?.chapters.find(c => c.id === state.chapterId);
    const owner = scope === "book" ? prospective : scope === "chapter" ? targetChapter :
      targetChapter?.pages.find(p => p.id === state.pageId);
    if (!owner) return;
    owner.backgroundLayers = next;
    delete owner.background;
    const result = await transfer(state.saveBackground(assetId, bytes, prospective));
    if (result) return setError(fileName + " · " + result);
    const now = useEditor.getState();
    if (now.config !== state.config || now.pageId !== state.pageId || now.chapterId !== state.chapterId || now.campaignId !== state.campaignId) return;
    setError("");
    save(next);
    select(id);
  };
  const pixels = selected && state.backgroundSizes[selected.assetId];
  const ratio = pixels && pixels[0] / pixels[1];
  const view = backgroundArea(state.bookTarget, state.skinId, canvasViewport(projectBook(state.config.campaigns, state.bookTarget, state.skinId), state.skinId),
    state.config.campaigns.find(entry => entry.id === state.campaignId)?.chapters.find(entry => entry.id === state.chapterId)?.pages.find(entry => entry.id === state.pageId), selected?.scroll);
  const box = selected && pixels && layerPlacement(selected, pixels, view);
  return <fieldset className="space-y-2" data-layer-scope={scope} data-page-layers={scope === "page" ? "" : undefined}>
    <legend>{uiText(titles[scope])}</legend>
    <BackgroundSourceLine scope={scope} source={source} />
    <div className="flex flex-wrap gap-2">
      <button className="ghost" data-tour={scope === "book" ? "graph-background" : undefined} onClick={() => pick()}>
        + {uiText("ui.uploadPNG")}
      </button>
      {scope !== "book" && <button className="ghost" disabled={!independent} onClick={() => { save(); select(); }}>
        {uiText(scope === "page" ? "ui.followTheChapter" : "ui.followTheBook")}
      </button>}
      <button className="ghost" onClick={() => { save([]); select(); }}>
        {uiText(scope === "page" ? "ui.noBackgroundOnThisPage" : scope === "chapter" ? "ui.noBackgroundForThisChapter" : "ui.clear")}
      </button>
    </div>
    <input hidden ref={picker} aria-label={uiText("ui.uploadBackgroundPNG")} type="file" accept="image/png" onChange={async e => {
      const file = e.target.files?.[0];
      const id = replacing.current;
      e.target.value = "";
      if (file) await add(new Uint8Array(await file.arrayBuffer()), file.name, id);
    }} />
    {error && <p role="alert">{error}</p>}
    {scope === "book" && <p className="text-xs text-[var(--muted)]">{uiText("ui.chaptersAndPagesCanSetTheirOwnBackground")}</p>}
    {scope !== "book" && independent && !!layers.length &&
      <p className="text-xs">{uiText(scope === "page" ? "ui.layers.independent" : "ui.layers.chapterIndependent")}</p>}
    {!!Object.keys(state.backgroundFiles).length && <MiddleSelect className="w-full" value="" onChange={e => {
      const key = e.target.value;
      if (key) void add(state.backgroundFiles[key], layers.find(l => l.assetId === key)?.fileName ?? key);
    }}><option value="">{uiText("ui.layers.reuse")}</option>
      {Object.keys(state.backgroundFiles).map(key => <option key={key} value={key}>{layers.find(l => l.assetId === key)?.fileName ?? key}</option>)}
    </MiddleSelect>}
    {layers.map((layer, i) => <div key={layer.id} draggable onDragStart={e => e.dataTransfer.setData("application/x-layer", String(i))}
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); move(parseInt(e.dataTransfer.getData("application/x-layer")), i); }}
      className="flex min-w-0 items-center gap-1 rounded border"
      style={layer === selected ? { borderColor: "var(--accent)", background: "var(--accent-2)" } : { borderColor: "transparent" }}>
      <button className="ghost flex min-w-0 flex-1 items-center gap-2" aria-pressed={layer === selected} onClick={() => select(layer.id)}>
        <img src={state.backgroundUrls[layer.assetId]} alt="" width={32} style={{ maxHeight: 40, objectFit: "contain" }} />
        <span className="truncate">{layer.fileName ?? layer.assetId}<br/>{Math.ceil((state.backgroundFiles[layer.assetId]?.length ?? 0) / 1024)} KB</span>
      </button>
      <button className="ghost" aria-label={uiText("ui.moveUp")} disabled={!i} onClick={() => move(i, i-1)}>↑</button>
      <button className="ghost" aria-label={uiText("ui.moveDown")} disabled={i === layers.length-1} onClick={() => move(i, i+1)}>↓</button>
      <button className="ghost" aria-label={uiText("ui.delete")} onClick={() => { save(layers.filter(l => l !== layer)); if (layer === selected) select(); }}>×</button>
    </div>)}
    {selected && <div className="space-y-2" key={selected.id}>
      <button className="ghost" onClick={() => pick(selected.id)}>{uiText("ui.replacePNG")}</button>
      {(["visible", "aboveGraph", "lockAspect"] as const).map(key => <label className="block" key={key}>
        <input type="checkbox" checked={selected[key] ?? true} onChange={e => {
          const checked = e.target.checked;
          if (key === "lockAspect" && checked && selected.placement && ratio) {
            patch(selected, { lockAspect: true, placement: resize(selected.placement, "width", selected.placement.width, ratio) });
          } else patch(selected, { [key]: checked });
        }}/> {uiText(key === "visible" ? "ui.visible" : "ui.layers." + key)}
      </label>)}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="ghost" aria-pressed={unlocked} onClick={() => select(selected.id, !unlocked)}>
          {uiText(unlocked ? "ui.lockBackground" : "ui.unlockToAdjust")}
        </button>
        {selected.placement && <button type="button" className="ghost" onClick={() => {
          const placement = selected.placement!;
          const point = center(placement.width, placement.height);
          patch(selected, { placement: selected.fit === "original" ? point : undefined });
        }}>{uiText("ui.resetPosition")}</button>}
      </div>
      {box && pixels && <PlacementFields box={box} pixels={pixels} locked={selected.lockAspect !== false}
        onChange={placement => patch(selected, { placement })} />}
      <label className="field">{uiText("ui.fit2")}<MiddleSelect value={selected.fit ?? "cover"} onChange={e => {
        const fit = e.target.value as BackgroundFit;
        patch(selected, fit === "original" && pixels && box
          ? { fit, placement: { ...box, width: pixels[0], height: pixels[1] } } : { fit });
      }}>
        <option value="original">{uiText("ui.layers.original")}</option>
        {FITS.map(f => <option key={f.id} value={f.id}>{uiText(f.label)}</option>)}</MiddleSelect></label>
      <label className="field">{uiText("ui.opacity")} {Math.round((selected.opacity ?? BG_DEFAULT_OPACITY)*100)}%
        <input type="range" min="5" max="100" value={(selected.opacity ?? BG_DEFAULT_OPACITY)*100} onChange={e => patch(selected,{ opacity: Number(e.target.value)/100 })}/></label>
      <label className="field">{uiText("ui.scrolling")}<MiddleSelect value={selected.scroll ?? "fixed"} onChange={e => patch(selected, { scroll: e.target.value as BackgroundScroll })}>
        {SCROLLS.map(s => <option key={s.id} value={s.id}>{uiText(s.label)}</option>)}</MiddleSelect></label>
    </div>}
  </fieldset>;
}

function BackgroundSourceLine({ scope, source }: { scope: Scope; source: Scope }) {
  const select = useEditor(state => state.select);
  const open = () => {
    if (source === "book") window.dispatchEvent(new Event("tzgq:show-book-background"));
    else select({ kind: source });
  };
  return <p className="text-xs text-[var(--muted)]" data-layer-source={source}>
    {uiText("ui.layers.source")}{uiText("ui." + source)}
    {source !== scope && <button type="button" className="ghost" onClick={open}>{uiText("ui.openSetting")}</button>}
  </p>;
}

export function backgroundPixels(bytes: Uint8Array | undefined) {
  if (!bytes) return undefined;
  try { return pngSize(bytes); } catch { return undefined; }
}
