import { useState } from "react";
import { structureText } from "../../export/recipeText";
import { structureView } from "../../guide/structure";
import type { SiteLocale } from "../../i18n/registry";
import { message } from "../../i18n/messages";
import type { Condition, Quest } from "../../schema/quest";
import { PICTURE_LIMIT, pictureCount, structureRoom } from "../../schema/questStructures";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { StructureEditor } from "../guide/StructureEditor";
import { useItemDescription } from "../RecipePicture";
import { StructureArt } from "../StructureArt";
import { BlockSize } from "../StructureDialog";
import { useFitScale } from "../useFitScale";
import { Caption } from "./Field";
import { useFieldIssues } from "./FieldIssues";
import "../guide/guide.css";

type Built = Extract<Condition, { type: "build_structure" }>;
type Pictures = Pick<Quest, "recipes" | "structures" | "conditions">;
const COLUMN = structureRoom({}, "dark");

/** The structure that players have to build (docs/spec/structure-condition.md). It becomes one step to undo. */
export function BuildDialog({ quest, initial, onCommit, onClose }: { quest?: Pictures; initial: Built; onCommit: (entry: Built) => void; onClose: () => void }) {
  const { siteLocale } = useEditor(), describe = useItemDescription();
  // A new condition shows its picture as long as there is room for one.
  const [entry, setEntry] = useState<Built>(() => quest && !quest.conditions.some(({ id }) => id === initial.id) && pictureCount(quest) >= PICTURE_LIMIT ? { ...initial, picture: undefined } : initial);
  /** A new number shows the other structure from its first layer. */
  const [shown, show] = useState(0), { place, scale } = useFitScale(COLUMN.width);
  const room = structureRoom(entry, "dark"), { width, height } = structureView(entry, room), empty = !entry.cells.some(Boolean);
  const drawn = (quest?.structures ?? []).filter(part => part.cells.some(Boolean));
  return <Modal title={uiText("ui.build.title")} onClose={onClose} onSubmit={() => { if (!empty) { onCommit(entry); onClose(); } }}
    footer={<button className="primary" disabled={empty}>{uiText("ui.confirm")}</button>}>
    <div className="recipe-dialog" data-build-dialog>
      <Caption text="ui.build.rules" />
      {!!drawn.length && <div className="build-copies">{drawn.map((part, i) => <button key={i} type="button" className="ghost" data-build-copy={i} onClick={() => {
        setEntry({ ...entry, size: part.size, blockIds: part.blockIds, cells: part.cells, iconSize: part.iconSize });
        show(shown + 1);
      }}>{message(siteLocale, "ui.build.copy", { n: i + 1 })}</button>)}</div>}
      <div ref={place} className="recipe-board">
        {empty ? <p className="recipe-materials">{uiText("ui.structures.empty")}</p>
          : <div className="recipe-picture" style={{ width: width * scale, height: height * scale }}><StructureArt part={entry} room={room} scale={scale} /></div>}
        {!empty && <p className="recipe-materials">{structureText(entry, siteLocale as SiteLocale, id => describe(id).name)}</p>}
      </div>
      <StructureEditor key={shown} part={entry} onChange={setEntry} />
      {entry.picture && <BlockSize part={entry} onChange={part => setEntry({ ...entry, iconSize: part.iconSize })} />}
    </div>
  </Modal>;
}

export function BuildFields({ quest, entry, field, onChange }: { quest: Quest; entry: Built; field: string; onChange: (entry: Built) => void }) {
  const [open, setOpen] = useState(false), { siteLocale } = useEditor();
  const { attributes, feedback } = useFieldIssues(field + ".cells");
  const count = entry.cells.filter(Boolean).length, full = !entry.picture && pictureCount(quest) >= PICTURE_LIMIT;
  return <div className="field build-field">
    <button type="button" className="recipe-open" data-build-open {...attributes} onClick={() => setOpen(true)}>
      <span className="recipe-row-art">{count > 0 && <StructureArt part={{ ...entry, iconSize: undefined }} room={{ width: 32, height: 32 }} />}</span>
      <span><strong>{uiText("ui.build.edit")}</strong><small>{message(siteLocale, "ui.build.info", { size: entry.size.join("×"), count })}</small></span>
    </button>
    {feedback}
    <Caption text="ui.build.rules" />
    <label className="entry-checkbox"><input type="checkbox" data-build-picture checked={!!entry.picture} disabled={full}
      onChange={event => onChange({ ...entry, picture: event.target.checked || undefined })} />{uiText("ui.build.picture")}</label>
    {full && <small className="field-hint">{message(siteLocale, "ui.structures.full", { max: PICTURE_LIMIT })}</small>}
    {open && <BuildDialog quest={quest} initial={entry} onCommit={onChange} onClose={() => setOpen(false)} />}
  </div>;
}
