import { useRef, useState } from "react";
import { pngSize } from "../nineSlice";
import {
  BG_DEFAULT_OPACITY, BOOK_BACKGROUND_ID, backgroundSource, chapterBackgroundId, pageBackgroundId, resolveBackground,
} from "../../export/background";
import type { BackgroundConfig, BackgroundFit, BackgroundScroll } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";

const FITS: { id: BackgroundFit; label: string }[] = [
  { id: "cover", label: "铺满裁切" },
  { id: "stretch", label: "拉伸" },
  { id: "tile", label: "平铺" },
];
const SCROLLS: { id: BackgroundScroll; label: string }[] = [
  { id: "fixed", label: "固定" },
  { id: "scroll", label: "跟随画布" },
];

export function BookBackgroundCard() {
  const background = useEditor(state => state.config.background);
  const setBookBackground = useEditor(state => state.setBookBackground);
  return <>
    <BackgroundEditor
      title="任务图谱背景"
      value={background}
      assetId={BOOK_BACKGROUND_ID}
      onChange={setBookBackground}
    />
    <p className="text-xs text-[var(--muted)]">{uiText("章节和页面可在各自属性里单独设置背景")}</p>
  </>;
}

export function ChapterBackgroundCard({ chapterId, value }: { chapterId: string; value: BackgroundConfig | null | undefined }) {
  const updateChapter = useEditor(state => state.updateChapter);
  const [picking, setPicking] = useState(false);
  const mode = value === null ? "off" : value || picking ? "custom" : "inherit";
  return <div className="space-y-2">
    <label className="field">{uiText("自定义背景")}
      <select aria-label={uiText("自定义背景")} value={mode} onChange={event => {
        const next = event.target.value;
        setPicking(next === "custom" && !value);
        if (next === "inherit") updateChapter(chapterId, { background: undefined });
        else if (next === "off") updateChapter(chapterId, { background: null });
      }}>
        <option value="inherit">{uiText("跟随书本")}</option>
        <option value="custom">{uiText("单独上传")}</option>
        <option value="off">{uiText("本章不使用背景")}</option>
      </select>
    </label>
    {mode === "custom" && <BackgroundEditor
      title="本章背景"
      value={value ?? undefined}
      assetId={chapterBackgroundId(chapterId)}
      onChange={background => updateChapter(chapterId, { background })}
    />}
    {mode !== "custom" && <p className="text-xs text-[var(--muted)]">{mode === "off" ? uiText("本章不显示背景。") : uiText("跟随书本设置中的任务图谱背景。")}</p>}
    <BackgroundSourceLine page={false} />
  </div>;
}

export function PageBackgroundCard({ pageId, value }: { pageId: string; value: BackgroundConfig | null | undefined }) {
  const setPageBackground = useEditor(state => state.setPageBackground);
  const [picking, setPicking] = useState(false);
  const mode = value === null ? "off" : value || picking ? "custom" : "inherit";
  return <div className="space-y-2">
    <label className="field">{uiText("自定义背景")}
      <select aria-label={uiText("自定义背景")} value={mode} onChange={event => {
        const next = event.target.value;
        setPicking(next === "custom" && !value);
        if (next === "inherit") setPageBackground(undefined);
        else if (next === "off") setPageBackground(null);
      }}>
        <option value="inherit">{uiText("跟随章节")}</option>
        <option value="custom">{uiText("单独上传")}</option>
        <option value="off">{uiText("本页不使用背景")}</option>
      </select>
    </label>
    {mode === "custom" && <BackgroundEditor
      title="本页背景"
      value={value ?? undefined}
      assetId={pageBackgroundId(pageId)}
      onChange={setPageBackground}
    />}
    {mode !== "custom" && <p className="text-xs text-[var(--muted)]">{mode === "off" ? uiText("本页不显示背景。") : uiText("跟随章节的背景。")}</p>}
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
  const label = source.level === "page" ? "本页" : source.level === "chapter" ? "章节" : "书本";
  const open = () => {
    if (source.level === "book") window.dispatchEvent(new Event("tzgq:show-book-background"));
    else select({ kind: source.level });
  };
  return <p className="text-xs text-[var(--muted)]">
    {uiText("当前生效的背景来自：")}{uiText(label)}
    {" "}
    <button type="button" className="ghost" onClick={open}>{uiText("前往设置")}</button>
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
      <button data-tour={assetId === BOOK_BACKGROUND_ID ? "graph-background" : undefined} type="button" className="ghost" onClick={() => picker.current?.click()}>{uiText(value ? "更换 PNG" : "上传 PNG")}</button>
      {value && <button type="button" className="ghost" onClick={() => { setError(""); onChange(undefined); }}>{uiText("清除")}</button>}
    </div>
    <input ref={picker} hidden type="file" accept="image/png" aria-label={uiText("上传背景 PNG")} onChange={event => {
      void upload(event.target.files?.[0]);
      event.target.value = "";
    }} />
    {error && <p role="alert">{error}</p>}
    {value && <>
      <BackgroundAdjust value={value} onChange={onChange} />
      <label className="field">{uiText("填充方式")}
        <select aria-label={uiText("填充方式")} value={resolved?.fit} onChange={event => onChange({ ...value, fit: event.target.value as BackgroundFit })}>
          {FITS.map(fit => <option key={fit.id} value={fit.id}>{uiText(fit.label)}</option>)}
        </select>
      </label>
      <label className="field">{uiText("透明度")} {Math.round((resolved?.opacity ?? BG_DEFAULT_OPACITY) * 100)}%
        <input aria-label={uiText("透明度")} type="range" min={5} max={100} value={Math.round((resolved?.opacity ?? BG_DEFAULT_OPACITY) * 100)}
          onChange={event => onChange({ ...value, opacity: Number(event.target.value) / 100 })} />
      </label>
      <label className="field">{uiText("滚动方式")}
        <select aria-label={uiText("滚动方式")} value={resolved?.scroll} onChange={event => onChange({ ...value, scroll: event.target.value as BackgroundScroll })}>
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
      {uiText(unlocked ? "锁定背景" : "解锁调整")}
    </button>
    {value.placement && <button type="button" className="ghost" onClick={() => {
      const next = { ...value };
      delete next.placement;
      onChange(next);
    }}>{uiText("重置位置")}</button>}
  </div>;
}

export function backgroundPixels(bytes: Uint8Array | undefined) {
  if (!bytes) return undefined;
  try { return pngSize(bytes); } catch { return undefined; }
}
