import { useRef, useState } from "react";
import { canvasViewport, projectBook } from "../canvasFit";
import { pngSize } from "../nineSlice";
import {
  BG_DEFAULT_OPACITY, BOOK_BACKGROUND_ID, backgroundSource, chapterBackgroundId, effectiveLayers, layerPlacement, backgroundDigest, backgroundFileError, resolveBackground,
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

export function BookBackgroundCard() {
  const background = useEditor(state => state.config.background);
  const setBookBackground = useEditor(state => state.setBookBackground);
  return <>
    <BackgroundEditor
      title="ui.questGraphBackground"
      value={background}
      assetId={BOOK_BACKGROUND_ID}
      onChange={setBookBackground}
    />
    <p className="text-xs text-[var(--muted)]">{uiText("ui.chaptersAndPagesCanSetTheirOwnBackground")}</p>
  </>;
}

export function ChapterBackgroundCard({ chapterId, value }: { chapterId: string; value: BackgroundConfig | null | undefined }) {
  const updateChapter = useEditor(state => state.updateChapter);
  const [picking, setPicking] = useState(false);
  const mode = value === null ? "off" : value || picking ? "custom" : "inherit";
  return <div className="space-y-2">
    <label className="field">{uiText("ui.customBackground")}
      <select aria-label={uiText("ui.customBackground")} value={mode} onChange={event => {
        const next = event.target.value;
        setPicking(next === "custom" && !value);
        if (next === "inherit") updateChapter(chapterId, { background: undefined });
        else if (next === "off") updateChapter(chapterId, { background: null });
      }}>
        <option value="inherit">{uiText("ui.followTheBook")}</option>
        <option value="custom">{uiText("ui.uploadForThisChapter")}</option>
        <option value="off">{uiText("ui.noBackgroundForThisChapter")}</option>
      </select>
    </label>
    {mode === "custom" && <BackgroundEditor
      title="ui.chapterBackground"
      value={value ?? undefined}
      assetId={chapterBackgroundId(chapterId)}
      onChange={background => updateChapter(chapterId, { background })}
    />}
    {mode !== "custom" && <p className="text-xs text-[var(--muted)]">{mode === "off" ? uiText("ui.thisChapterShowsNoBackground") : uiText("ui.usesTheBookBackground")}</p>}
    <BackgroundSourceLine page={false} />
  </div>;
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

function PlacementFields({ box, ratio, onChange }: {
  box: Placement;
  ratio?: number;
  onChange: (placement: Placement) => void;
}) {
  return <div className="grid grid-cols-2 gap-2">
    {(["x", "y", "width", "height"] as const).map(field => {
      const position = field === "x" || field === "y";
      return <label className="field" key={field}>
        {position ? field.toUpperCase() : uiText("ui." + field)}
        {/* Keep intermediate values like a lone minus sign in the input until commit. */}
        <input type="number" step="any" key={box[field]} defaultValue={box[field]}
          onKeyDown={event => {
            if (event.key === "Escape") event.currentTarget.value = String(box[field]);
            else if (event.key !== "Enter") return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.blur();
          }}
          onBlur={({ currentTarget: input }) => {
            const value = input.valueAsNumber;
            const next = resize(box, field, value, ratio);
            if (!Object.values(next).every(Number.isFinite) || next.width <= 0 || next.height <= 0) {
              input.value = String(box[field]);
            } else if (value !== box[field]) onChange(next);
          }}
        />
      </label>;
    })}
  </div>;
}

export function PageBackgroundCard() {
  const state = useEditor();
  const chapter = state.config.campaigns.find(c => c.id === state.campaignId)?.chapters.find(c => c.id === state.chapterId);
  const page = chapter?.pages.find(p => p.id === state.pageId);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const replacing = useRef<string | undefined>(undefined);
  if (!page || !chapter) return null;
  // Match draw order without mutating the page or its undo history.
  const layers = [...effectiveLayers(state.config.background, chapter, page)]
    .sort((a, b) => Number(a.aboveGraph) - Number(b.aboveGraph));
  const independent = !!page.backgroundLayers;
  const selected = layers.find(layer => layer.id === state.activeLayer) ?? layers.at(-1);
  const select = (activeLayer?: string) => useEditor.setState({ activeLayer, backgroundUnlocked: false });
  const patch = (layer: BackgroundLayer, fields: Partial<BackgroundLayer>) => {
    state.setLayers(layers.map(item => item === layer ? { ...item, ...fields } : item));
    if (fields.aboveGraph !== undefined) select(layer.id);
  };
  const move = (from: number, to: number) => {
    if (!layers[to] || !layers[from] || from === to) return;
    const next = [...layers];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, { ...item, aboveGraph: layers[to].aboveGraph });
    state.setLayers(next);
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
    prospective.campaigns.find(c => c.id === state.campaignId)!.chapters.find(c => c.id === state.chapterId)!
      .pages.find(p => p.id === state.pageId)!.backgroundLayers = next;
    const result = await state.saveBackground(assetId, bytes, prospective);
    if (result) return setError(fileName + " · " + result);
    const now = useEditor.getState();
    if (now.config !== state.config || now.pageId !== page.id || now.chapterId !== chapter.id) return;
    setError("");
    state.setLayers(next);
    select(id);
  };
  const pixels = selected && state.backgroundSizes[selected.assetId];
  const ratio = pixels && pixels[0] / pixels[1];
  const view = canvasViewport(projectBook(state.config.campaigns, state.bookTarget, state.skinId), state.skinId);
  const box = selected && pixels && layerPlacement(selected, pixels, view);
  return <fieldset className="space-y-2" data-page-layers="">
    <legend>{uiText("ui.pageBackground")}</legend>
    <div className="flex flex-wrap gap-2">
      <button className="ghost" onClick={() => pick()}>+ {uiText("ui.uploadPNG")}</button>
      <button className="ghost" disabled={!independent} onClick={() => { state.setLayers(undefined); select(); }}>{uiText("ui.followTheChapter")}</button>
      <button className="ghost" onClick={() => { state.setLayers([]); select(); }}>{uiText("ui.noBackgroundOnThisPage")}</button>
    </div>
    <input hidden ref={picker} type="file" accept="image/png" onChange={async e => {
      const file = e.target.files?.[0];
      const id = replacing.current;
      e.target.value = "";
      if (file) await add(new Uint8Array(await file.arrayBuffer()), file.name, id);
    }} />
    {error && <p role="alert">{error}</p>}
    {!independent && <BackgroundSourceLine page />}
    {independent && <p className="text-xs">{uiText("ui.layers.independent")}</p>}
    {!!Object.keys(state.backgroundFiles).length && <select className="w-full" value="" onChange={e => {
      const key = e.target.value;
      if (key) void add(state.backgroundFiles[key], layers.find(l => l.assetId === key)?.fileName ?? key);
    }}><option value="">{uiText("ui.layers.reuse")}</option>
      {Object.keys(state.backgroundFiles).map(key => <option key={key} value={key}>{layers.find(l => l.assetId === key)?.fileName ?? key}</option>)}
    </select>}
    {layers.map((layer, i) => <div key={layer.id} draggable onDragStart={e => e.dataTransfer.setData("application/x-layer", String(i))}
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); move(parseInt(e.dataTransfer.getData("application/x-layer")), i); }}
      className="flex items-center gap-1 rounded border"
      style={layer === selected ? { borderColor: "var(--accent)", background: "var(--accent-2)" } : { borderColor: "transparent" }}>
      <button className="ghost flex min-w-0 flex-1 items-center gap-2" aria-pressed={layer === selected} onClick={() => select(layer.id)}>
        <img src={state.backgroundUrls[layer.assetId]} alt="" width={32} style={{ maxHeight: 40, objectFit: "contain" }} />
        <span className="truncate">{layer.fileName ?? layer.assetId}<br/>{Math.ceil((state.backgroundFiles[layer.assetId]?.length ?? 0) / 1024)} KB</span>
      </button>
      <button className="ghost" aria-label={uiText("ui.moveUp")} disabled={!i} onClick={() => move(i, i-1)}>↑</button>
      <button className="ghost" aria-label={uiText("ui.moveDown")} disabled={i === layers.length-1} onClick={() => move(i, i+1)}>↓</button>
      <button className="ghost" aria-label={uiText("ui.delete")} onClick={() => { state.setLayers(layers.filter(l => l !== layer)); if (layer === selected) select(); }}>×</button>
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
      <BackgroundAdjust value={selected} onChange={value => value && patch(selected, {
        placement: pixels && selected.fit === "original" ? center(...pixels) : value.placement,
      })} />
      {box && pixels && <PlacementFields box={box} ratio={selected.lockAspect === false ? undefined : ratio}
        onChange={placement => patch(selected, { placement })} />}
      <label className="field">{uiText("ui.fit2")}<select value={selected.fit ?? "cover"} onChange={e => {
        const fit = e.target.value as BackgroundFit;
        patch(selected, fit === "original" && pixels && box
          ? { fit, placement: { ...box, width: pixels[0], height: pixels[1] } } : { fit });
      }}>
        <option value="original">{uiText("ui.layers.original")}</option>
        {FITS.map(f => <option key={f.id} value={f.id}>{uiText(f.label)}</option>)}</select></label>
      <label className="field">{uiText("ui.opacity")} {Math.round((selected.opacity ?? 0.6)*100)}%
        <input type="range" min="5" max="100" value={(selected.opacity ?? 0.6)*100} onChange={e => patch(selected,{ opacity: Number(e.target.value)/100 })}/></label>
      <label className="field">{uiText("ui.scrolling")}<select value={selected.scroll ?? "fixed"} onChange={e => patch(selected, { scroll: e.target.value as BackgroundScroll })}>
        {SCROLLS.map(s => <option key={s.id} value={s.id}>{uiText(s.label)}</option>)}</select></label>
    </div>}
  </fieldset>;
}

function BackgroundSourceLine({ page }: { page: boolean }) {
  const config = useEditor(state => state.config);
  const campaignId = useEditor(state => state.campaignId);
  const chapterId = useEditor(state => state.chapterId);
  const pageId = useEditor(state => state.pageId);
  const select = useEditor(state => state.select);
  const campaign = config.campaigns.find(entry => entry.id === campaignId);
  const chapter = campaign?.chapters.find(entry => entry.id === chapterId);
  const authored = chapter?.pages.find(entry => entry.id === pageId);
  if (!chapter) return null;
  const source = backgroundSource(config.background, chapter, page ? authored : undefined);
  const label = source.level === "page" ? "ui.thisPage" : source.level === "chapter" ? "ui.chapter" : "ui.book";
  const open = () => {
    if (source.level === "book") window.dispatchEvent(new Event("tzgq:show-book-background"));
    else select({ kind: source.level });
  };
  return <p className="text-xs text-[var(--muted)]">
    {uiText("ui.currentBackgroundComesFrom")}{uiText(label)}
    {" "}
    <button type="button" className="ghost" onClick={open}>{uiText("ui.openSetting")}</button>
  </p>;
}

function BackgroundEditor({ title, value, assetId, onChange }: {
  title: string;
  value: BackgroundConfig | undefined;
  assetId: string;
  onChange: (background: BackgroundConfig | undefined) => void;
}) {
  const saveBackground = useEditor(state => state.saveBackground);
  const url = useEditor(state => value ? state.backgroundUrls[value.assetId] : undefined);
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const resolved = value ? resolveBackground(value) : undefined;
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const state = useEditor.getState();
    const invalid = backgroundFileError(bytes, state.siteLocale);
    if (invalid) return setError(file.name + " · " + invalid);
    const key = "img_" + (await backgroundDigest(bytes)).slice(0, 28);
    const prospective = structuredClone(state.config);
    if (assetId === BOOK_BACKGROUND_ID) prospective.background = { assetId: key };
    else {
      const chapter = prospective.campaigns.find(c => c.id === state.campaignId)?.chapters.find(c => c.id === state.chapterId);
      if (chapter) chapter.background = { assetId: key };
    }
    const problem = await saveBackground(key, bytes, prospective);
    setError(problem ? file.name + " · " + problem : "");
    if (!problem && state.config === useEditor.getState().config) onChange({ ...(value ?? {}), assetId: key, fit: value?.fit, opacity: value?.opacity, scroll: value?.scroll });
  };
  return <fieldset className="space-y-2">
    <legend>{uiText(title)}</legend>
    {url && <img src={url} alt="" width={96} height={54} style={{ objectFit: "cover", opacity: resolved?.opacity ?? BG_DEFAULT_OPACITY }} />}
    <div className="flex flex-wrap gap-2">
      <button data-tour={assetId === BOOK_BACKGROUND_ID ? "graph-background" : undefined} type="button" className="ghost" onClick={() => picker.current?.click()}>{uiText(value ? "ui.replacePNG" : "ui.uploadPNG")}</button>
      {value && <button type="button" className="ghost" onClick={() => { setError(""); onChange(undefined); }}>{uiText("ui.clear")}</button>}
    </div>
    <input ref={picker} hidden type="file" accept="image/png" aria-label={uiText("ui.uploadBackgroundPNG")} onChange={event => {
      void upload(event.target.files?.[0]);
      event.target.value = "";
    }} />
    {error && <p role="alert">{error}</p>}
    {value && <>
      <BackgroundAdjust value={value} onChange={onChange} />
      <label className="field">{uiText("ui.fit2")}
        <select aria-label={uiText("ui.fit2")} value={resolved?.fit} onChange={event => onChange({ ...value, fit: event.target.value as BackgroundFit })}>
          {FITS.map(fit => <option key={fit.id} value={fit.id}>{uiText(fit.label)}</option>)}
        </select>
      </label>
      <label className="field">{uiText("ui.opacity")} {Math.round((resolved?.opacity ?? BG_DEFAULT_OPACITY) * 100)}%
        <input aria-label={uiText("ui.opacity")} type="range" min={5} max={100} value={Math.round((resolved?.opacity ?? BG_DEFAULT_OPACITY) * 100)}
          onChange={event => onChange({ ...value, opacity: Number(event.target.value) / 100 })} />
      </label>
      <label className="field">{uiText("ui.scrolling")}
        <select aria-label={uiText("ui.scrolling")} value={resolved?.scroll} onChange={event => onChange({ ...value, scroll: event.target.value as BackgroundScroll })}>
          {SCROLLS.map(scroll => <option key={scroll.id} value={scroll.id}>{uiText(scroll.label)}</option>)}
        </select>
      </label>
    </>}
  </fieldset>;
}

function BackgroundAdjust({ value, onChange }: { value: BackgroundConfig; onChange: (background: BackgroundConfig | undefined) => void }) {
  const unlocked = useEditor(state => state.backgroundUnlocked);
  const setUnlocked = useEditor(state => state.setBackgroundUnlocked);
  return <div className="flex flex-wrap gap-2">
    <button type="button" className="ghost" aria-pressed={unlocked} onClick={() => setUnlocked(!unlocked)}>
      {uiText(unlocked ? "ui.lockBackground" : "ui.unlockToAdjust")}
    </button>
    {value.placement && <button type="button" className="ghost" onClick={() => {
      const next = { ...value };
      delete next.placement;
      onChange(next);
    }}>{uiText("ui.resetPosition")}</button>}
  </div>;
}

export function backgroundPixels(bytes: Uint8Array | undefined) {
  if (!bytes) return undefined;
  try { return pngSize(bytes); } catch { return undefined; }
}
