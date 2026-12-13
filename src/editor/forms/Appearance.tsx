import { editorArtwork, releaseItemIconIds, useReleaseArt } from "../releaseArt";
import { AppearancePresets } from "./AppearancePresets";
import { useMemo, useRef, useState } from "react";
import type { Quest } from "../../schema/quest";
import { questShape, shapes } from "../../schema/quest";
import { detailName } from "../../export/detailUi";
import { editorIconChoices } from "../../skin/itemArt";
import { isUploadIconId } from "../../skin/uploads";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { NodeArtwork } from "../NodeArtwork";
import { Caption, Field } from "./Field";
import { MAX_SEQUENCE_FRAMES } from "../../export/iconSequence";
import { usePickerSelection } from "../pickerSelection";

export const shapeLabels = { circle: "圆形", square: "方形", diamond: "菱形" };

export function Appearance({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  const skinId = useEditor(state => state.skinId);
  return <>
    <IconField value={quest.icon} alternatives={quest.iconIds ?? []} onCommit={icon => onChange({ icon })}
      onChoose={(icon, alternatives) => onChange({ icon, iconIds: alternatives?.length ? alternatives : undefined })} />
    <div className="shape-picker" role="group" aria-label={uiText("形状")}>
      {shapes.map(shape => <button type="button" key={shape} aria-pressed={questShape(quest) === shape} onClick={() => onChange({ shape })}>
        <NodeArtwork skin={skinId} shape={shape} state="active" selected={false} />
        <span>{uiText(shapeLabels[shape])}</span>
      </button>)}
    </div>
    <AppearancePresets quest={quest} />
  </>;
}

export function IconField({ value, alternatives, onCommit, onChoose }: {
  value: string; alternatives?: string[]; onCommit: (icon: string) => void;
  onChoose?: (icon: string, alternatives?: string[]) => void;
}) {
  const { iconUrls, uploadedIconIds } = useEditor();
  const release = useReleaseArt();
  const [picking, setPicking] = useState(false);
  const source = editorArtwork(value, iconUrls, release, uploadedIconIds);
  return <>
    <div className="appearance-icon">
      <div className="appearance-thumbnail">{source && <img src={source} alt="" />}</div>
      <div>
        <button type="button" data-tour="icon-picker" className="ghost" onClick={() => setPicking(true)}>{uiText("选择…")}</button>
        <IconUpload onSelect={onCommit} />
      </div>
    </div>
    <Field field="icon" label={uiText("图标")} value={value} onCommit={onCommit}
      hint={uiText("可输入原版标识符或选择已导入图标。")} />
    {picking && <IconGrid value={value} alternatives={alternatives} close={() => setPicking(false)} choose={(icon, ids) => {
      (onChoose ?? onCommit)(icon, ids);
      setPicking(false);
    }} />}
  </>;
}

// Keep legacy projects selectable without offering two copies of the same block.
const pickerIconId = (id: string) => id === "minecraft:magma" ? "minecraft:magma_block" : id;

export function IconGrid({ value, alternatives, close, choose }: { value: string; alternatives?: string[]; close: () => void; choose: (id: string, alternatives?: string[]) => void }) {
  const { iconUrls, uploadedIconIds, locale, itemNames } = useEditor();
  const release = useReleaseArt();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const selection = usePickerSelection(pickerIconId(value), alternatives?.map(pickerIconId) ?? [], MAX_SEQUENCE_FRAMES);
  const options = useMemo(() => [...new Set([...editorIconChoices(), ...releaseItemIconIds(release), ...Object.keys(iconUrls),
    ...(alternatives ? [value, ...alternatives] : [])].map(pickerIconId))]
    .flatMap(id => {
      const url = editorArtwork(id, iconUrls, release, uploadedIconIds);
      if (!url) return [];
      const catalog = release?.catalog?.items[id];
      const names = detailName(id, "item", itemNames);
      const en = names?.[0] ?? catalog?.en_US ?? id;
      const zh = names?.[1] ?? catalog?.zh_CN ?? id;
      return [{ id, url, en, zh }];
    }), [iconUrls, itemNames, release, uploadedIconIds, alternatives, value]);
  const needle = query.trim().toLowerCase().replaceAll("_", " ");
  const matches = options.filter(({ id, en, zh }) =>
    [id, en, zh].some(text => text.toLowerCase().replaceAll("_", " ").includes(needle)));
  const accept = () => {
    const [primary, ...other] = selection.ids;
    if (primary && (selection.multiple || alternatives?.length)) choose(primary, other);
  };
  return <Modal title={uiText("选择图标")} onClose={close} onSubmit={accept}
    footer={selection.multiple || alternatives?.length ? <button type="submit" className="primary" disabled={!selection.ids.length}>{uiText("确认")}</button> : null}>
    <label className="field">{uiText("搜索图标")}
      <input data-tour="icon-search" autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(60); }} />
    </label>
    {alternatives && <label className="modal-check"><input type="checkbox" checked={selection.multiple}
      onChange={event => selection.toggleMultiple(event.target.checked)} />{uiText("多选")}</label>}
    {selection.multiple && <Caption text={uiText("已选 {n} / {max}").replace("{n}", String(selection.ids.length)).replace("{max}", String(MAX_SEQUENCE_FRAMES))} />}
    <div className="icon-grid">{matches.slice(0, limit).map(({ id, url, en, zh }) =>
      <button type="button" data-tour="icon-result" key={id} title={id} aria-pressed={selection.ids.includes(id)}
        disabled={selection.multiple && selection.ids.length >= MAX_SEQUENCE_FRAMES && !selection.ids.includes(id)}
        onClick={() => selection.multiple ? selection.pick(id) : choose(id)}>
        <img src={url} alt="" loading="lazy" /><span>{locale === "zh_CN" ? zh : en}</span>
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
    <button type="button" className="ghost" onClick={() => picker.current?.click()}>{uiText(standalone ? "上传 PNG 图标" : "上传…")}</button>
    <input ref={picker} hidden aria-label={uiText("上传 PNG 图标")} type="file" accept="image/png" onChange={event => {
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
