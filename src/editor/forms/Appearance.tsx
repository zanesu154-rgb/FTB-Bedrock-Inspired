import { editorArtwork, useReleaseArt } from "../releaseArt";
import { AppearancePresets } from "./AppearancePresets";
import { useMemo, useRef, useState } from "react";
import type { Quest } from "../../schema/quest";
import { questShape, shapes } from "../../schema/quest";
import { detailName } from "../../export/detailUi";
import { editorIconChoices } from "../../skin/itemArt";
import { isUploadIconId } from "../../skin/uploads";
import { VANILLA_ICONS } from "../../skin/vanilla-icons";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { NodeArtwork } from "../NodeArtwork";
import { Field } from "./Field";

export const shapeLabels = { circle: "圆形", square: "方形", diamond: "菱形" };

export function Appearance({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  const { skinId, iconUrls, uploadedIconIds } = useEditor();
  const release = useReleaseArt();
  const [picking, setPicking] = useState(false);
  const source = editorArtwork(quest.icon, iconUrls, release, uploadedIconIds, skinId);
  return <>
    <div className="appearance-icon">
      <div className="appearance-thumbnail">{source && <img src={source} alt="" />}</div>
      <div>
        <button className="ghost" onClick={() => setPicking(true)}>{uiText("选择…")}</button>
        <IconUpload onSelect={icon => onChange({ icon })} />
      </div>
    </div>
    <Field field="icon" label={uiText("图标")} value={quest.icon} onCommit={icon => onChange({ icon })}
      hint={uiText("可输入原版标识符或选择已导入图标。")} />
    <div className="shape-picker" role="group" aria-label={uiText("形状")}>
      {shapes.map(shape => <button type="button" key={shape} aria-pressed={questShape(quest) === shape} onClick={() => onChange({ shape })}>
        <NodeArtwork skin={skinId} shape={shape} state="active" selected={false} />
        <span>{uiText(shapeLabels[shape])}</span>
      </button>)}
    </div>
    <AppearancePresets quest={quest} />
    {picking && <IconGrid value={quest.icon} close={() => setPicking(false)} choose={icon => {
      onChange({ icon });
      setPicking(false);
    }} />}
  </>;
}

export function IconGrid({ value, close, choose }: { value: string; close: () => void; choose: (id: string) => void }) {
  const { iconUrls, uploadedIconIds, siteLocale, itemNames, skinId } = useEditor();
  const release = useReleaseArt();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const options = useMemo(() => [...new Set([...editorIconChoices(), ...Object.keys(VANILLA_ICONS), ...Object.keys(iconUrls)])]
    .flatMap(id => {
      const url = editorArtwork(id, iconUrls, release, uploadedIconIds, skinId);
      const label = detailName(id, "item", itemNames)?.[siteLocale === "zh_CN" ? 1 : 0] ?? id;
      return url ? [{ id, url, label }] : [];
    }), [iconUrls, siteLocale, itemNames, release, uploadedIconIds, skinId]);
  const needle = query.trim().toLowerCase();
  const matches = options.filter(({ id, label }) => id.toLowerCase().includes(needle) || label.toLowerCase().includes(needle));
  return <Modal title={uiText("选择图标")} onClose={close} onSubmit={event => event.preventDefault()} footer={null}>
    <label className="field">{uiText("搜索图标")}
      <input autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(60); }} />
    </label>
    <div className="icon-grid">{matches.slice(0, limit).map(({ id, url, label }) =>
      <button type="button" key={id} title={id} aria-pressed={id === value} onClick={() => choose(id)}>
        <img src={url} alt="" /><span>{label}</span>
      </button>)}</div>
    {!matches.length && <p>{uiText("没有匹配的图标")}</p>}
    {matches.length > limit && <button type="button" className="ghost" onClick={() => setLimit(limit + 60)}>{uiText("显示更多")}</button>}
  </Modal>;
}

export function IconUpload({ onSelect, standalone = false }: { onSelect: (id: string) => void; standalone?: boolean }) {
  const importBlobs = useEditor(state => state.importBlobs);
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [iconId, setIconId] = useState("custom_icon");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <>
    {!standalone && <button className="ghost" onClick={() => picker.current?.click()}>{uiText("上传…")}</button>}
    <input ref={picker} hidden={!standalone} aria-label={uiText("上传 PNG 图标")} type="file" accept="image/png" onChange={event => {
      setFile(event.target.files?.[0] ?? null);
      event.target.value = "";
      setIconId("custom_icon");
      setError("");
    }} />
    {file && <Modal title={uiText("上传图标")} onClose={() => setFile(null)} busy={busy}
      onSubmit={async () => {
        if (!isUploadIconId(iconId)) return;
        setBusy(true);
        setError("");
        try {
          await importBlobs([{ logicalId: iconId, blob: file }]);
          onSelect(iconId);
          setFile(null);
        } catch (error) {
          setError(error instanceof Error ? error.message : String(error));
        } finally {
          setBusy(false);
        }
      }}
      footer={<button className="modal-action" disabled={busy || !isUploadIconId(iconId)}>{uiText("上传")}</button>}>
      <label className="field">{uiText("逻辑图标 ID")}<input value={iconId} onChange={event => setIconId(event.target.value)} /></label>
      {!isUploadIconId(iconId) && <p>{uiText("请输入 1–32 位小写字母、数字或下划线，并避开系统贴图前缀。")}</p>}
      {error && <p role="alert">{error}</p>}
    </Modal>}
  </>;
}
