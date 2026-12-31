import { useState } from "react";
import { structureText } from "../export/recipeText";
import { structureIcon, structureView } from "../guide/structure";
import type { SiteLocale } from "../i18n/registry";
import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import type { Quest } from "../schema/quest";
import { PICTURE_LIMIT, pictureCount, pictured, structureRoom } from "../schema/questStructures";
import { STRUCTURE_LIMITS, type QuestStructure } from "../schema/structureShape";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { Slider } from "./guide/Slider";
import { StructureEditor } from "./guide/StructureEditor";
import { useItemDescription } from "./RecipePicture";
import { StructureArt } from "./StructureArt";
import { useFitScale } from "./useFitScale";
import "./guide/guide.css";

export type SaveStructures = (structures: QuestStructure[], strings: LangPack) => void;
export type StructureOwner = { quest: Pick<Quest, "id" | "recipes" | "structures" | "conditions">; namespace: string; save: SaveStructures };

export function useQuestStructures(quest: Quest): StructureOwner {
  const { campaignId, setStructures } = useEditor();
  return { quest, namespace: `tzgq.campaign.${campaignId}.quest.${quest.id}`, save: (structures, strings) => setStructures(quest.id, structures, strings) };
}

const blank = (): QuestStructure => ({ size: [3, 3, 3], blockIds: [], cells: Array(27).fill(0) });
const COLUMN = structureRoom({}, "dark");

/** How large the blocks are. By themselves they fit into the page without scrolling. */
export function BlockSize({ part, onChange }: { part: QuestStructure; onChange: (part: QuestStructure) => void }) {
  const { iconSize, ...whole } = part, [least, largest] = STRUCTURE_LIMITS.iconSizes;
  const most = structureIcon({ ...whole, iconSize: largest }, { ...COLUMN, height: Infinity }), own = structureIcon(whole, COLUMN);
  return <><Slider label={uiText("ui.guide.structure.scale")} value={Math.min(most, iconSize ?? Math.max(least, own))} min={least} max={most} onChange={value => onChange({ ...whole, iconSize: value })} />
    {iconSize ? <button type="button" className="ghost" data-structure-auto onClick={() => onChange(whole)}>{uiText("ui.structures.auto")}</button> : null}
    <small className="field-hint">{uiText("ui.structures.sizeHint")}</small></>;
}

/** All block pictures of one quest. Nothing is saved until it is confirmed, so the whole edit is one step to undo. */
export function StructureDialog({ owner: { quest, namespace, save }, start, onClose }: { owner: StructureOwner; start: number | "new"; onClose: () => void }) {
  const { lang, locale } = useEditor(), describe = useItemDescription();
  const limit = PICTURE_LIMIT - (quest.recipes?.length ?? 0) - pictured(quest).length;
  const [parts, setParts] = useState<QuestStructure[]>(() => {
    const current = quest.structures ?? [];
    return !current.length || start === "new" && current.length < limit ? [...current, blank()] : current;
  });
  const [index, setIndex] = useState(start === "new" ? parts.length - 1 : Math.min(start, parts.length - 1));
  /** A new number shows the other picture from its first layer. */
  const [shown, show] = useState(0), [texts, setTexts] = useState<Record<string, string>>({});
  const part = parts[index], { place, scale } = useFitScale(COLUMN.width);
  const room = structureRoom(part, "dark"), { width, height } = structureView(part, room);
  const open = (next: number, list = parts) => { setParts(list); setIndex(next); show(shown + 1); };
  const change = (next: QuestStructure) => setParts(parts.map((entry, i) => i === index ? next : entry));
  const remove = () => {
    const rest = parts.filter((_, i) => i !== index);
    open(Math.max(0, Math.min(index, rest.length - 1)), rest.length ? rest : [blank()]);
  };
  const move = (by: number) => {
    const list = [...parts], [moved] = list.splice(index, 1);
    list.splice(index + by, 0, moved);
    open(index + by, list);
  };
  const valueOf = (key?: string) => key && (texts[key] ?? resolveProjectText(lang, locale, key).value);
  const field = (kind: "titleKey" | "textKey", label: string, hint: string, placeholder = "") => {
    const key = part[kind];
    return <label className="field">{label}
      <input data-structure-text={kind} value={key ? texts[key] ?? lang[locale]?.[key] ?? "" : ""} placeholder={key && texts[key] === undefined && valueOf(key) || placeholder} onChange={event => {
        const used = key ?? `${namespace}.structure.${crypto.randomUUID().slice(0, 8)}`;
        setTexts({ ...texts, [used]: event.target.value });
        if (!key) change({ ...part, [kind]: used });
      }} />
      <small className="field-hint">{hint}</small></label>;
  };
  const submit = () => {
    const strings: Record<string, string> = {};
    const settle = (entry: QuestStructure): QuestStructure => {
      const next = { ...entry };
      for (const kind of ["titleKey", "textKey"] as const) {
        const key = next[kind], value = key && texts[key];
        if (!key) continue;
        // An emptied text stays as long as another language has one.
        if (!value?.trim() && !Object.entries(lang).some(([id, table]) => (value === undefined || id !== locale) && table[key]?.trim())) delete next[kind];
        else if (value !== undefined) strings[key] = value.trim();
      }
      return next;
    };
    const kept = parts.filter(entry => entry.cells.some(Boolean)).map(settle);
    save(kept, Object.keys(strings).length ? { [locale]: strings } as LangPack : {} as LangPack);
    onClose();
  };
  const below = (own?: string) => structureText(part, locale as SiteLocale, id => describe(id).name, own);
  return <Modal title={uiText("ui.guide.structure")} onClose={onClose} onSubmit={submit} footer={<button className="primary">{uiText("ui.confirm")}</button>}>
    <div className="recipe-dialog" data-structure-dialog={quest.id}>
      <small className="field-hint">{uiText("ui.structures.displayOnly")}</small>
      <div className="recipe-tabs">
        {parts.map((_, i) => <button key={i} type="button" aria-pressed={i === index} onClick={() => open(i)}>{uiText("ui.structures.number").replace("{n}", String(i + 1))}</button>)}
        {parts.length < limit && <button type="button" data-structure-new aria-label={uiText("ui.structures.add")} title={uiText("ui.structures.add")} onClick={() => open(parts.length, [...parts, blank()])}>+</button>}
        <span className="recipe-tab-actions">
          {parts.length > 1 && <>
            <button type="button" className="ghost" disabled={!index} aria-label={uiText("ui.moveUp")} title={uiText("ui.moveUp")} onClick={() => move(-1)}>←</button>
            <button type="button" className="ghost" disabled={index === parts.length - 1} aria-label={uiText("ui.moveDown")} title={uiText("ui.moveDown")} onClick={() => move(1)}>→</button>
          </>}
          <button type="button" className="ghost" data-structure-delete onClick={remove}>{uiText("ui.delete")}</button>
        </span>
      </div>
      <div ref={place} className="recipe-board" data-structure-preview>
        {part.titleKey && <p className="recipe-materials">{valueOf(part.titleKey)}</p>}
        {!part.cells.some(Boolean) ? <p className="recipe-materials">{uiText("ui.structures.empty")}</p>
          : <div className="recipe-picture" style={{ width: width * scale, height: height * scale }}><StructureArt part={part} room={room} scale={scale} /></div>}
        <p className="recipe-materials">{below(valueOf(part.textKey))}</p>
      </div>
      {field("titleKey", uiText("ui.title"), uiText("ui.structures.titleHint"))}
      <StructureEditor key={shown} part={part} onChange={change} />
      <BlockSize part={part} onChange={change} />
      {field("textKey", uiText("ui.recipe.text"), uiText("ui.structures.textHint"), below())}
    </div>
  </Modal>;
}

/** The block pictures in the properties panel, for quests and bounties. */
export function StructureList({ owner }: { owner: StructureOwner }) {
  const { lang, locale } = useEditor(), describe = useItemDescription();
  const parts = owner.quest.structures ?? [], full = pictureCount(owner.quest) >= PICTURE_LIMIT;
  const [open, setOpen] = useState<number | "new">();
  const save = (next: QuestStructure[]) => owner.save(next, {} as LangPack);
  const move = (index: number, by: number) => {
    const list = [...parts], [moved] = list.splice(index, 1);
    list.splice(index + by, 0, moved);
    save(list);
  };
  const text = (key?: string) => key ? resolveProjectText(lang, locale, key).value : "";
  return <div className="structure-list">
    {parts.map((part, i) => <div key={i} className="recipe-row" data-structure-row={i}>
      <button type="button" className="recipe-open" onClick={() => setOpen(i)}>
        <span className="recipe-row-art"><StructureArt part={{ ...part, iconSize: undefined }} room={{ width: 32, height: 32 }} /></span>
        <span><strong>{text(part.titleKey) || uiText("ui.structures.number").replace("{n}", String(i + 1))}</strong>
          <small>{structureText(part, locale as SiteLocale, id => describe(id).name, text(part.textKey))}</small></span>
      </button>
      <button type="button" className="ghost" disabled={!i} aria-label={uiText("ui.moveUp")} title={uiText("ui.moveUp")} onClick={() => move(i, -1)}>↑</button>
      <button type="button" className="ghost" disabled={i === parts.length - 1} aria-label={uiText("ui.moveDown")} title={uiText("ui.moveDown")} onClick={() => move(i, 1)}>↓</button>
      <button type="button" className="ghost" aria-label={uiText("ui.delete")} title={uiText("ui.delete")} onClick={() => save(parts.filter(entry => entry !== part))}>×</button>
    </div>)}
    <button type="button" data-structure-add-new disabled={full} onClick={() => setOpen("new")}>+ {uiText("ui.structures.add")}</button>
    {full && <small className="field-hint">{uiText("ui.structures.full").replace("{max}", String(PICTURE_LIMIT))}</small>}
    {open !== undefined && <StructureDialog owner={owner} start={open} onClose={() => setOpen(undefined)} />}
  </div>;
}
