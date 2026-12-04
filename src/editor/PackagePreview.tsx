import { useComparison } from "./useComparison";
import { canvasSize, GUI_SCALES, SCREEN_PRESETS } from "./canvasFit";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { controlRect } from "./uiLayout";
import { computeGuiLayout, type GuiScale } from "./guiLayout";
import { edgeVisual, nodeVisual } from "./preview";
import { buildPackFiles } from "../export/mcaddon";
import { fetchAsset, loadTemplate } from "../export/loadTemplate";
import { detailMarker } from "../export/detailUi";
import { FRAME_PREFIX, LOCKED } from "../export/contract";
import { type UiControl } from "../export/jsonUi";
import { skinView, VANILLA_ICONS } from "../skin/vanilla-icons";
import { packageIconUrl } from "../skin/itemArt";
import { parseLang, type LangPack } from "../schema/lang";
import { useEditor } from "../store/editorStore";
import { newIdentity } from "../store/progressMode";
import { pngSize, type Rect, type TextureMetadata } from "./nineSlice";
import { UiTexture, type Texture } from "./UiTexture";

const isControl = (value: UiControl | string | undefined): value is UiControl => !!value && typeof value === "object";
type Artifact = Awaited<ReturnType<typeof buildPackFiles>> & {
  controls: Record<string, UiControl | string | undefined>;
  textures: Map<string, Texture>;
  language: LangPack;
};
type Slot = { index: number; label: string; texture?: string; icon?: string; data?: string };
let previewTemplate: ReturnType<typeof loadTemplate> | undefined;
const vanillaByTexture = new Map(Object.entries(VANILLA_ICONS).map(([id, texture]) => [texture, id]));
const UI_FILE = "Quests_RP/ui/chest_screen.json";

export function PackagePreview({ reference }: { reference: string | null }) {
  const state = useEditor();
  const viewport = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const [artifact, setArtifact] = useState<Artifact | null>(null);
  const [error, setError] = useState("");
  const [resolution, setResolution] = useState({ width: 1920, height: 1080 });
  const [preset, setPreset] = useState("1920x1080");
  const [guiScale, setGuiScale] = useState<GuiScale>("auto");
  const [inspect, setInspect] = useState(false);
  const [bounds, setBounds] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const { config, lang, skinId, iconUrls, readUploads, projectId } = state;
  const comparison = useComparison(projectId);
  const overlay = comparison.settings;
  const screen = overlay?.enabled ? { width: overlay.width, height: overlay.height } : resolution;
  const scale = overlay?.enabled ? overlay.scale : guiScale;


  useEffect(() => {
    const element = viewport.current!;
    const observer = new ResizeObserver(([entry]) => setSpace({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let canceled = false;
    const urls: string[] = [];
    setArtifact(null);
    setError("");
    async function generate() {
      try {
        previewTemplate ??= loadTemplate().catch((error: unknown) => { previewTemplate = undefined; throw error; });
        const [template, uploads] = await Promise.all([previewTemplate, readUploads()]);
        const result = await buildPackFiles({
          config, lang, skin: skinView(skinId, Object.keys(iconUrls)), identity: newIdentity(),
          template, uploads, loadFrame: fetchAsset, confirmOverLimit: true,
        }, true);
        if (canceled) return;
        const chest = readJson<Record<string, UiControl>>(result.files, UI_FILE)!;
        const root = chest.tzgq_quest_book.controls![0].tzgq_data;
        const entries = root.controls ?? [];
        const shared = entries.filter(group => !Object.keys(group).some(name => name.startsWith("tzgq_page_") || name.startsWith("tzgq_detail_")));
        const controls = Object.fromEntries(entries.flatMap(group => Object.entries(group))
          .filter(([name]) => name.startsWith("tzgq_page_"))
          .map(([name, page]) => [name, { ...root, controls: [...shared, ...(page.controls ?? []),
            ...entries.filter(group => Object.keys(group)[0].startsWith(`tzgq_detail_${name.slice("tzgq_page_".length)}-`)),
          ] }]));
        const textures = new Map<string, Texture>();
        for (const [path, bytes] of result.files) {
          if (!path.startsWith("Quests_RP/textures/") || !path.endsWith(".png")) continue;
          const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
          urls.push(url);
          textures.set(path.slice("Quests_RP/".length, -4), {
            url, pixels: pngSize(bytes), metadata: readJson<TextureMetadata>(result.files, path.replace(/\.png$/, ".json")),
          });
        }
        const languageFor = (locale: keyof LangPack) => parseLang(
          new TextDecoder().decode(result.files.get(`Quests_RP/texts/${locale}.lang`)),
        );
        setArtifact({ ...result, controls, textures, language: { en_US: languageFor("en_US"), zh_CN: languageFor("zh_CN") } });
      } catch (failure) {
        if (!canceled) setError(failure instanceof Error ? failure.message : String(failure));
      }
    }
    void generate();
    return () => { canceled = true; urls.forEach(URL.revokeObjectURL); };
  }, [config, lang, skinId, iconUrls, projectId, readUploads]);

  const page = artifact?.built.pages.find((entry) =>
    entry.campaignId === state.campaignId && entry.chapterId === state.chapterId && entry.pageId === state.pageId);
  const campaign = config.campaigns.find(({ id }) => id === state.campaignId);
  const chapter = campaign?.chapters.find(({ id }) => id === state.chapterId);
  const activeDetail = detail && campaign?.quests.find((quest) => quest.id === detail && quest.pageId === state.pageId && quest.chapterId === state.chapterId);
  let screenStatus: ReactNode;
  let detailToggle: ReactNode;
  let content: ReactNode = <p className="preview-message" role={error ? "alert" : "status"}>{error || "正在生成包内预览…"}</p>;

  if (artifact && page && campaign && chapter) {
    const control = artifact.controls[`tzgq_page_${page.layoutId}`];
    const text = (key: string) => artifact.language[state.locale][key] ?? artifact.language.en_US[key] ?? key;
    const quests = new Map(campaign.quests.map((quest) => [quest.id, quest]));
    const slots: Slot[] = page.actions.map((action, index) => {
      const chapter = campaign.chapters.find(({ id }) => id === action.id);
      const quest = action.id ? quests.get(action.id) : undefined;
      if (action.kind === "quest" && quest) {
        return { index, label: text(quest.titleKey), icon: quest.icon,
          texture: `textures/tzgq/${FRAME_PREFIX}${page.placed[index].shape}_${nodeVisual(state.preview, quest.deps)}` };
      }
      if (action.kind === "chapter" && chapter) {
        return { index, label: text(chapter.titleKey), icon: chapter.icon };
      }
      return { index, label: text(`tzgq.ui.${action.kind}`) };
    });
    for (const [index, edge] of page.edges.entries()) {
      const from = quests.get(edge.from);
      const to = quests.get(edge.to);
      if (!from || !to) continue;
      slots.push({ index: page.actions.length + index, label: "",
        texture: `textures/tzgq/${edge.texture}_${edgeVisual(state.preview, from.deps, to.deps) ?? LOCKED}` });
    }
    const detailEntry = page.details?.find(({ quest }) => quest.id === (activeDetail && activeDetail.id));
    const firstQuest = page.details?.[0]?.quest.id;
    const selectedQuest = state.selection?.kind === "quest" ? state.selection.id : firstQuest;
    const rootData = "page:" + page.layoutId + (detailEntry ? detailMarker(detailEntry.id) : "");
    const d = page.detailStart ?? 0;
    const addData = (index: number, data: string, label = "") => {
      slots[index - 1] = { index: index - 1, data, label };
    };
    if (detailEntry) {
      const { quest } = detailEntry;
      const status = nodeVisual(state.preview, quest.deps);
      addData(d, "|enabled|", text("tzgq.ui.back"));
      addData(d + 1, "|enabled|", text("tzgq.ui.inspect"));
      addData(d + 4, `|${status}|`);
      quest.conditions.forEach((entry, i) => {
        const count = "count" in entry ? entry.count : 1;
        const complete = status === "claimable" || status === "complete";
        addData(d + 5 + i, `${complete ? count : 0}/${count}${complete ? "|done|" : ""}`);
        if (status === "active" && (entry.type === "checkmark" || entry.type === "collect" && entry.consume)) {
          addData(d + 17 + i, "|enabled|", text("tzgq.ui.submit"));
        }
      });
      quest.rewards.forEach((_, i) => {
        addData(d + 11 + i, status === "complete" ? "|claimed|" : status === "locked" ? "|locked|" :
          status === "claimable" ? "|available|" : "|reward|");
        if (status === "claimable") addData(d + 23 + i, "|enabled|", text("tzgq.ui.claim"));
      });
    }
    detailToggle = <button type="button" aria-pressed={!!detailEntry} disabled={!firstQuest} onClick={() =>
      setDetail(detailEntry ? null : page.details?.find(({ quest }) => quest.id === selectedQuest)?.quest.id ?? firstQuest ?? null)}>详情预览</button>;
    const act = (slot: Slot) => {
      if (detailEntry) {
        if (slot.index + 1 === d) setDetail(null);
        return;
      }
      const action = page.actions[slot.index];
      if (!action) return;
      if (action.kind === "chapter") {
        const target = campaign.chapters.find(({ id }) => id === action.id);
        if (target) state.openPage(campaign.id, target.id, target.pages[0].id);
      } else if (action.kind === "quest" && action.id) {
        state.select({ kind: "quest", id: action.id });
        setDetail(action.id);
      } else if (action.kind === "prev" || action.kind === "next") {
        const index = chapter.pages.findIndex(({ id }) => id === state.pageId) + (action.kind === "prev" ? -1 : 1);
        if (chapter.pages[index]) state.openPage(campaign.id, chapter.id, chapter.pages[index].id);
      } else if (action.kind === "close") state.setDisplay("graph");
      else if (action.kind === "back" || action.kind === "list") state.setDisplay("list");
    };
    if (isControl(control)) {
      const required = { width: (page.width + 15) / .75 + 16, height: page.height + 73 };
      const gui = computeGuiLayout(screen, scale, required);
      const canvas = canvasSize(gui.screen);
      const rect = controlRect({ x: 0, y: 0, ...gui.screen }, control);
      const displayScale = Math.min(space.width / screen.width, space.height / screen.height, 1);
      screenStatus = <output>GUI ×{gui.scale} · {Number(gui.screen.width.toFixed(2))} × {Number(gui.screen.height.toFixed(2))} GUI 单位
        {(page.width > canvas.width || page.height > canvas.height) && <strong role="alert"> · 当前分辨率与 GUI 缩放下该页放不下（{gui.maxScale ? `最大 ×${gui.maxScale}` : "无可用倍率"}）</strong>}
      </output>;
      if (displayScale > 0) content = <div className="package-scaled" style={{
        width: screen.width * displayScale, height: screen.height * displayScale,
      }}>
        <div className="simulated-screen" style={{
          width: screen.width, height: screen.height, transform: `scale(${displayScale})`,
          backgroundImage: reference ? `url("${reference}")` : undefined, backgroundSize: "cover", backgroundPosition: "center",
        }}>
          <div className={`package-shell json-ui-scene ${bounds ? "show-ui-bounds" : ""}`} lang={state.locale}
            data-package-scale={gui.scale} style={{
              width: rect.width, height: rect.height, left: rect.x * gui.scale, top: rect.y * gui.scale,
              transform: `scale(${gui.scale})`,
            }}>
            {drawChildren(control, rect, {
              artifact, slots, page, text, act, rootData, detailOpen: !!detailEntry,
            })}
          </div>
          {overlay?.enabled && comparison.url && <img className="screenshot-overlay" src={comparison.url} alt=""
            style={{ opacity: overlay.opacity, mixBlendMode: overlay.difference ? "difference" : "normal" }} />}
        </div>
      </div>;
    }
  }
  return <div className="package-preview">
    <div className="preview-boundaries simulation-controls">
      <label><input type="checkbox" checked={bounds} onChange={(event) => setBounds(event.target.checked)} />显示控件边界</label>
      {detailToggle}
      <button type="button" aria-pressed={inspect} onClick={() => setInspect(!inspect)}>素材检视</button>
      <label>屏幕模拟 <select value={preset} onChange={(event) => {
        const value = event.target.value;
        setPreset(value);
        if (value !== "custom") {
          const [width, height] = value.split("x").map(Number);
          setResolution({ width, height });
        }
      }}>
        {SCREEN_PRESETS.map(({ width, height }) => <option key={width} value={`${width}x${height}`}>{width}×{height}</option>)}
        <option value="custom">自定义</option>
      </select></label>
      {preset === "custom" && (["width", "height"] as const).map((axis) => <input key={axis} type="number" min={1} max={16384}
        aria-label={axis === "width" ? "屏幕宽度" : "屏幕高度"} value={resolution[axis]} onChange={(event) => {
          const value = event.target.valueAsNumber;
          if (Number.isFinite(value)) setResolution({ ...resolution, [axis]: Math.min(16384, Math.max(1, Math.round(value))) });
        }} />)}
      <label>GUI 缩放 <select value={guiScale} onChange={(event) => {
        setGuiScale(event.target.value === "auto" ? "auto" : Number(event.target.value) as GuiScale);
      }}>
        <option value="auto">自动</option>{GUI_SCALES.map((value) => <option key={value}>{value}</option>)}
      </select></label>
      {overlay && <label><input type="checkbox" checked={overlay.enabled}
        onChange={event => comparison.update({ enabled: event.target.checked })} />叠图对比</label>}
      {overlay?.enabled && <>
        <label>游戏截图<input type="file" accept="image/png,image/jpeg,image/webp"
          onChange={event => {
            const file = event.target.files?.[0];
            if (file) comparison.update({ screenshot: file });
          }} /></label>
        {overlay.screenshot && <button type="button" onClick={() => comparison.update({ screenshot: undefined })}>清除截图</button>}
        {(["width", "height"] as const).map(axis => <label key={axis}>{axis === "width" ? "截图宽度" : "截图高度"}
          <input type="number" min={1} max={16384} key={overlay.projectId} defaultValue={overlay[axis]}
            onBlur={event => {
              const value = event.target.valueAsNumber;
              if (Number.isInteger(value) && value > 0 && value <= 16384) comparison.update({ [axis]: value });
              else event.target.value = String(overlay[axis]);
            }} />
        </label>)}
        <label>截图 GUI 缩放 <select value={overlay.scale} onChange={event => comparison.update({
          scale: Number(event.target.value) as typeof overlay.scale,
        })}>{GUI_SCALES.map(value => <option key={value}>{value}</option>)}</select></label>
        <label>叠图透明度 <input type="range" min={0} max={1} step={.05} value={overlay.opacity}
          onChange={event => comparison.update({ opacity: event.target.valueAsNumber })} /></label>
        <label><input type="checkbox" checked={overlay.difference}
          onChange={event => comparison.update({ difference: event.target.checked })} />差异高亮</label>
      </>}
      {comparison.error && <span role="alert">{comparison.error}</span>}
      {screenStatus}
    </div>
    <div ref={viewport} className="package-viewport" hidden={inspect}>{content}</div>
    {inspect && <div className="texture-inspector">
      {artifact ? [...artifact.textures.entries()].map(([name, texture]) => <section key={name}>
        <h3>{name}</h3>
        <div><img src={texture.url} alt="原图" loading="lazy" /><span>{texture.pixels.join("×")}</span>
          {texture.metadata && <UiTexture texture={texture} width={120} height={64} />}</div>
        {texture.metadata && <code>{JSON.stringify(texture.metadata)}</code>}
      </section>) : <p>{error || "正在读取包内素材…"}</p>}
    </div>}
  </div>;
}

type Scene = {
  artifact: Artifact;
  slots: Slot[];
  rootData: string;
  detailOpen: boolean;
  page: Artifact["built"]["pages"][number];
  act: (slot: Slot) => void;
  text: (key: string) => string;
};

function drawChildren(control: UiControl, parent: Rect, scene: Scene, slot?: Slot): ReactNode {
  const children = control.controls?.flatMap((group) => Object.entries(group)) ?? [];
  const caption = children.find(([name]) => name === "caption")?.[1].text;
  return children.map(([name, value]) => drawControl(name, value, parent, scene, slot, caption));
}

const cssNames: Record<string, string> = {
  sidebar: "tzgq-sidebar", campaign: "tzgq-campaign", graph: "tzgq-canvas",
  title: "tzgq-title", selected: "tzgq-chapter-selected", frame: "tzgq-frame",
};

function drawControl(name: string, control: UiControl, parent: Rect, scene: Scene, inherited?: Slot, caption?: string): ReactNode {
  const actionIndex = /^action_(\d+)$/.exec(name)?.[1];
  const slot = typeof control.collection_index === "number" ? scene.slots[control.collection_index - 1] :
    actionIndex === undefined ? inherited : scene.slots[Number(actionIndex)];
  const rect = controlRect({ x: 0, y: 0, width: parent.width, height: parent.height }, control, (() => {
    const texture = control.texture ? scene.artifact.textures.get(control.texture) : undefined;
    const size = texture?.metadata?.base_size ?? texture?.pixels;
    return size ? { width: size[0], height: size[1] } : undefined;
  })());
  const style = { left: rect.x, top: rect.y, width: rect.width, height: rect.height, zIndex: control.layer ?? 0, opacity: control.alpha };
  const className = `json-ui-control ${cssNames[name] ?? name.replaceAll("_", "-")}`;
  if (rect.width <= 0 || rect.height <= 0) return null;
  const visible = control.bindings?.find(({ target_property_name }) => target_property_name === "#visible");
  if (visible) {
    const expression = visible.source_property_name ?? "";
    const data = control.collection_index === 0 ? scene.rootData : slot?.data ?? slot?.texture ?? "";
    const token = /#hover_text - '([^']+)'/.exec(expression)?.[1];
    const exact = / = '([^']+)'\)$/.exec(expression)?.[1];
    if (expression.startsWith("(not (not") ? token && data.includes(token) :
        expression.startsWith("(not") ? token && !data.includes(token) : exact && exact !== data) return null;
  }
  const action = slot && scene.page.actions[slot.index];
  if (control.type === "button" && slot) {
    const highlight = control.controls?.[0].highlight;
    const hover = highlight?.texture && scene.artifact.textures.get(highlight.texture);
    const buttonStyle = { ...style, "--ui-hover-opacity": highlight?.alpha ?? 1 } as CSSProperties;
    return <button key={name} type="button" className={`${className} json-ui-button`} data-ui-control={name}
      style={buttonStyle} disabled={action?.kind === "claim_all" || scene.detailOpen && !!action} aria-label={caption ? scene.text(caption) : slot.label} onClick={() => scene.act(slot)}>
      {hover && <span className="json-ui-button-hover"><UiTexture texture={hover} width={rect.width} height={rect.height} /></span>}
    </button>;
  }
  const extra = actionIndex !== undefined && action?.kind === "quest" ? " package-node" :
    actionIndex !== undefined && action?.kind === "chapter" ? " package-chapter" : "";
  const textureBinding = control.bindings?.some(({ target_property_name }) => target_property_name === "#texture");
  const textureKey = (textureBinding ? slot?.texture : undefined) ?? control.texture;
  const texture = textureKey && scene.artifact.textures.get(textureKey);
  const vanillaId = textureKey && (slot?.icon ?? vanillaByTexture.get(textureKey));
  const fallback = !texture && vanillaId && (textureKey?.startsWith("textures/items/") || textureKey?.startsWith("textures/blocks/"))
    ? packageIconUrl(vanillaId) : undefined;
  const dataLabel = control.text === "#text" ? (slot?.data ?? "").replace(/\|[^|]+\|/g, "") : undefined;
  const label = dataLabel ?? (control.localize && control.text ? scene.text(control.text) : control.text);
  return <div key={name} className={className + extra} data-ui-control={name} data-texture={textureKey}
    style={{ ...style,
      color: control.color && `rgb(${control.color.map((channel) => channel * 255).join(" ")})`,
      textAlign: control.text_alignment === "center" ? "center" : undefined,
      overflow: control.clips_children ? "hidden" : undefined }}>
    {texture ? <UiTexture texture={texture} width={rect.width} height={rect.height} tiled={control.tiled} /> :
      fallback && <img src={fallback} width={rect.width} height={rect.height} alt="" />}
    {control.type === "label" && <span title={label} style={name === "description" ? { whiteSpace: "normal" } : undefined}>{label}</span>}
    {drawChildren(control, rect, scene, slot)}
  </div>;
}

function readJson<T>(files: Map<string, Uint8Array>, path: string): T | undefined {
  const bytes = files.get(path);
  return bytes ? JSON.parse(new TextDecoder().decode(bytes)) as T : undefined;
}
