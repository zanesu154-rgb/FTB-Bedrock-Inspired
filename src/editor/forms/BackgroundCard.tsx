import { useRef, useState } from "react";
import { pngSize } from "../nineSlice";
import {
  BG_DEFAULT_OPACITY, BOOK_BACKGROUND_ID, backgroundSource, chapterBackgroundId, pageBackgroundId, resolveBackground,
} from "../../export/background";
import type { BackgroundConfig, BackgroundFit, BackgroundScroll } from "../../schema/quest";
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

export function PageBackgroundCard({ pageId, value }: { pageId: string; value: BackgroundConfig | null | undefined }) {
  const setPageBackground = useEditor(state => state.setPageBackground);
  const [picking, setPicking] = useState(false);
  const mode = value === null ? "off" : value || picking ? "custom" : "inherit";
  return <div className="space-y-2">
    <label className="field">{uiText("ui.customBackground")}
      <select aria-label={uiText("ui.customBackground")} value={mode} onChange={event => {
        const next = event.target.value;
        setPicking(next === "custom" && !value);
        if (next === "inherit") setPageBackground(undefined);
        else if (next === "off") setPageBackground(null);
      }}>
        <option value="inherit">{uiText("ui.followTheChapter")}</option>
        <option value="custom">{uiText("ui.uploadForThisChapter")}</option>
        <option value="off">{uiText("ui.noBackgroundOnThisPage")}</option>
      </select>
    </label>
    {mode === "custom" && <BackgroundEditor
      title="ui.pageBackground"
      value={value ?? undefined}
      assetId={pageBackgroundId(pageId)}
      onChange={setPageBackground}
    />}
    {mode !== "custom" && <p className="text-xs text-[var(--muted)]">{mode === "off" ? uiText("ui.thisPageShowsNoBackground") : uiText("ui.usesTheChapterBackground")}</p>}
    <BackgroundSourceLine page />
  </div>;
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
    const problem = await saveBackground(assetId, bytes);
    setError(problem ?? "");
    if (!problem) onChange({ ...(value ?? {}), assetId, fit: value?.fit, opacity: value?.opacity, scroll: value?.scroll });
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
