import { transfer } from "../../whatsNew/transfers";
import { parseQuestIcons } from "../iconInput";
import { skinView } from "../../skin/vanilla-icons";
import { uiText as translate } from "../../i18n/messages";
import { useTransientError } from "../../ui/useSiteNotice";
import { catalogLocale } from "../../i18n/registry";
import { useResourceNames } from "../useResourceNames";
import { editorArtwork, releaseItemIconIds, useReleaseArt } from "../releaseArt";
import { AppearancePresets } from "./AppearancePresets";
import { useMemo, useRef, useState } from "react";
import type { Quest } from "../../schema/quest";
import { type Shape, questShape, shapes } from "../../schema/quest";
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

export const shapeLabels = { circle: "ui.circle", square: "ui.square", diamond: "ui.diamond" };

/** `value` is undefined when the selected quests differ. */
export function ShapePicker({ value, choose }: { value?: Shape; choose: (shape: Shape) => void }) {
  const skinId = useEditor(state => state.skinId);
  return <div className="shape-picker" role="group" aria-label={uiText("ui.shape")}>
    {shapes.map(shape => <button type="button" key={shape} aria-pressed={value === shape} onClick={() => choose(shape)}>
      <NodeArtwork skin={skinId} shape={shape} state="active" selected={false} />
      <span>{uiText(shapeLabels[shape])}</span>
    </button>)}
  </div>;
}

export function Appearance({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  return <>
    <IconField questId={quest.id} value={quest.icon} alternatives={quest.iconIds ?? []} onCommit={icon => onChange({ icon })}
      onChoose={(icon, alternatives) => onChange({ icon, iconIds: alternatives?.length ? alternatives : undefined })} />
    <ShapePicker value={questShape(quest)} choose={shape => onChange({ shape })} />
    <AppearancePresets quest={quest} />
  </>;
}

export function IconField({ questId, value, alternatives, onCommit, onChoose, field = "icon", label = uiText("ui.icon"), hint = uiText("ui.enterAVanillaIdentifierOrSelectAnImported"), liveWarning }: {
  label?: string; hint?: string; liveWarning?: (text: string) => string | undefined;
  questId?: string; field?: string;
  value: string; alternatives?: string[]; onCommit: (icon: string) => void;
  onChoose?: (icon: string, alternatives?: string[]) => void;
}) {
  const { iconUrls, uploadedIconIds } = useEditor();
  const release = useReleaseArt();
  const [picking, setPicking] = useState(false);
  const source = editorArtwork(value, iconUrls, release, uploadedIconIds);
  return <>
    <div className="appearance-icon">
      <div className="appearance-thumbnail">{source && <img className="editor-icon" src={source} alt="" />}</div>
      <div>
        <button type="button" data-tour="icon-picker" className="ghost" onClick={() => setPicking(true)}>{uiText("ui.choose")}</button>
        <IconUpload onSelect={onCommit} />
      </div>
    </div>
    {onChoose ? <QuestIconInput questId={questId} value={value} alternatives={alternatives} choose={onChoose} /> :
      <Field field={field} label={label} liveWarning={liveWarning} value={value} onCommit={onCommit}
        validate={singleIconError} hint={hint} />}
    {picking && <IconGrid value={value} alternatives={alternatives} close={() => setPicking(false)} choose={(icon, ids) => {
      (onChoose ?? onCommit)(icon, ids);
      setPicking(false);
    }} />}
  </>;
}

export function missingIconWarning(text: string, known: ReadonlySet<string>, id: string, chapter = false) {
  const icon = text.split(",").map(part => part.trim()).find(part => part && !part.includes(":") && !known.has(part));
  return icon ? translate(chapter ? "validation.chapterIcon" : "validation.questIcon", { id, icon }) : undefined;
}

export function singleIconError(text: string) {
  return text.includes(",") ? uiText("ui.singleIconOnly") : undefined;
}

export function QuestIconInput({ questId, value, alternatives = [], choose }: {
  questId?: string; value: string; alternatives?: string[]; choose: (icon: string, ids?: string[]) => void;
}) {
  const skin = useEditor(state => state.skinId);
  const urls = useEditor(state => state.iconUrls);
  const [warningFor, setWarningFor] = useState<string>();
  const current = [value, ...alternatives].join(", ");
  const known = useMemo(() => skinView(skin, Object.keys(urls)).icons, [skin, urls]);
  const parse = (text: string) => parseQuestIcons(text, known);
  return <>
    <Field key={current} resetOnCommit field="icon" label={uiText("ui.icon")} value={current} hint={uiText("ui.iconSequenceHint")}
      liveWarning={text => missingIconWarning(text, known, questId ?? "")}
      validate={text => {
        const { error } = parse(text);
        return error && translate("ui.invalidIconEntry", error);
      }}
      onCommit={text => {
        const result = parse(text);
        if (!result.patch) return;
        const { icon, iconIds } = result.patch;
        const next = [icon, ...(iconIds ?? [])].join(", ");
        setWarningFor(result.truncated ? next : undefined);
        if (next !== current) choose(icon, iconIds);
      }} />
    {warningFor === current && <small role="status">{uiText("ui.iconSequenceLimit")}</small>}
  </>;
}

// Keep legacy projects selectable without offering two copies of the same block.
const pickerIconId = (id: string) => id === "minecraft:magma" ? "minecraft:magma_block" : id;

export function IconGrid({ value, alternatives, close, choose, itemOnly }: { itemOnly?: boolean; value: string; alternatives?: string[]; close: () => void; choose: (id: string, alternatives?: string[]) => void }) {
  const { iconUrls, uploadedIconIds, locale, itemNames } = useEditor();
  const release = useReleaseArt();
  const lookup = useResourceNames(locale);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const selection = usePickerSelection(pickerIconId(value), alternatives?.map(pickerIconId) ?? [], MAX_SEQUENCE_FRAMES);
  const options = useMemo(() => [...new Set([...editorIconChoices(), ...releaseItemIconIds(release), ...Object.keys(iconUrls),
    ...(alternatives ? [value, ...alternatives] : [])].map(pickerIconId))]
    .flatMap(id => {
      if (itemOnly && id.startsWith("entity:")) return [];
      const url = editorArtwork(id, iconUrls, release, uploadedIconIds);
      if (!url) return [];
      const catalog = release?.catalog?.items[id];
      const names = detailName(id, "item", itemNames);
      const en = names?.[0] ?? catalog?.en_US ?? id;
      const zh = names?.[1] ?? catalog?.zh_CN ?? id;
      return [{ id, url, en, zh }];
    }), [iconUrls, itemNames, release, uploadedIconIds, alternatives, value, itemOnly]);
  const needle = query.trim().toLowerCase().replaceAll("_", " ");
  const matches = options.filter(({ id, en, zh }) =>
    [id, en, zh, lookup("item", id, en)].some(text => text.toLowerCase().replaceAll("_", " ").includes(needle)));
  const accept = () => {
    const [primary, ...other] = selection.ids;
    if (primary && (selection.multiple || alternatives?.length)) choose(primary, other);
  };
  return <Modal title={uiText("ui.chooseIcon")} onClose={close} onSubmit={accept}
    footer={selection.multiple || alternatives?.length ? <button type="submit" className="primary" disabled={!selection.ids.length}>{uiText("ui.confirm")}</button> : null}>
    <label className="field">{uiText("ui.searchIcons")}
      <input data-tour="icon-search" autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(60); }} />
    </label>
    {alternatives && <label className="modal-check"><input type="checkbox" checked={selection.multiple}
      onChange={event => selection.toggleMultiple(event.target.checked)} />{uiText("ui.multipleSelection")}</label>}
    {selection.multiple && <Caption text={uiText("ui.selectedNMax").replace("{n}", String(selection.ids.length)).replace("{max}", String(MAX_SEQUENCE_FRAMES))} />}
    <div className="icon-grid">{matches.slice(0, limit).map(({ id, url, en, zh }) =>
      <button type="button" data-tour="icon-result" key={id} title={id} aria-pressed={selection.ids.includes(id)}
        disabled={selection.multiple && selection.ids.length >= MAX_SEQUENCE_FRAMES && !selection.ids.includes(id)}
        onClick={() => selection.multiple ? selection.pick(id) : choose(id)}>
        <img className="editor-icon" src={url} alt="" loading="lazy" /><span>{lookup("item", id, { zh_CN: zh, en_US: en }[catalogLocale(locale)])}</span>
      </button>)}</div>
    {!matches.length && <p>{uiText("ui.noMatchingIcons")}</p>}
    {matches.length > limit && <button type="button" className="ghost" onClick={() => setLimit(limit + 60)}>{uiText("ui.showMore")}</button>}
  </Modal>;
}

export function IconUpload({ onSelect, standalone = false }: { onSelect: (id: string) => void; standalone?: boolean }) {
  const importBlobs = useEditor(state => state.importBlobs);
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [iconId, setIconId] = useState("custom_icon");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useTransientError();
  return <>
    <button type="button" className="ghost" onClick={() => picker.current?.click()}>{uiText(standalone ? "ui.uploadPNGIcon" : "ui.upload")}</button>
    <input ref={picker} hidden aria-label={uiText("ui.uploadPNGIcon")} type="file" accept="image/png" onChange={event => {
      setFile(event.target.files?.[0] ?? null);
      event.target.value = "";
      setIconId("custom_icon");
      setError("");
    }} />
    {file && <Modal title={uiText("ui.uploadIcon")} onClose={() => setFile(null)} busy={busy}
      onSubmit={async () => {
        if (!isUploadIconId(iconId)) return;
        setBusy(true);
        setError("");
        try {
          await transfer(importBlobs([{ logicalId: iconId, blob: file }]));
          onSelect(iconId);
          setFile(null);
        } catch (error) {
          setError(error instanceof Error ? error.message : String(error));
        } finally {
          setBusy(false);
        }
      }}
      footer={<button className="modal-action" disabled={busy || !isUploadIconId(iconId)}>{uiText("ui.upload2")}</button>}>
      <label className="field">{uiText("ui.iconID")}<input value={iconId} onChange={event => setIconId(event.target.value)} /></label>
      {!isUploadIconId(iconId) && <p>{singleIconError(iconId) ?? uiText("ui.use132LowercaseLettersDigitsOrUnderscores")}</p>}
      {error && <p role="alert">{error}</p>}
    </Modal>}
  </>;
}
