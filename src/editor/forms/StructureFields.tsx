import { MiddleSelect } from "../../ui/MiddleSelect";
import { IntegerField } from "./Field";
import { useState } from "react";
import type { Condition } from "../../schema/quest";
import { catalogLocale } from "../../i18n/registry";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { useFieldIssues } from "./FieldIssues";

type Entry = Extract<Condition, { type: "enter_structure" }>;
export function firstStructure() {
  return Object.values(useEditor.getState().importedResources).find(entry => entry.kind === "structure")?.id;
}

export function structureMenu(type: string, title: string) {
  const disabled = type === "enter_structure" && !firstStructure();
  return { disabled, label: uiText(title) + (disabled ? " · " + uiText("ui.structure.none") : "") };
}

export function StructureFields({ entry, onChange, field }: { entry: Entry; onChange: (value: Entry) => void; field?: string }) {
  const resources = useEditor(state => state.importedResources);
  const locale = catalogLocale(useEditor(state => state.locale));
  const id = useFieldIssues(field && field + ".structureId");
  const radius = useFieldIssues(field && field + ".radius");
  return <>
    <label className="field">{uiText("ui.structure.target")}
      <MiddleSelect {...id.attributes} value={entry.structureId} onChange={e => onChange({ ...entry, structureId: e.target.value })}>
        {!resources["structure:" + entry.structureId] && <option disabled value={entry.structureId}>{entry.structureId}</option>}
        {Object.values(resources).filter(row => row.kind === "structure").map(row =>
          <option key={row.id} value={row.id}>{row.names[locale] || row.names.en_US || row.names.zh_CN || row.id} · {row.packs[0]?.name}</option>)}
      </MiddleSelect>{id.feedback}
    </label>
    {field ? <IntegerField field={field + ".radius"} min={16} max={64} label={uiText("ui.structure.radius")}
      value={String(entry.radius)} onCommit={radius => onChange({ ...entry, radius })} /> :
    <label className="field">{uiText("ui.structure.radius")}
      <input {...radius.attributes} type="number" min={16} max={64} required value={entry.radius || ""}
        onChange={e => onChange({ ...entry, radius: Number(e.target.value) })} />{radius.feedback}
    </label>}
    <ol className="list-decimal pl-4 text-sm text-[var(--muted)]">
      {["custom", "spread", "distance", "prediction", "update", "locate"].map(key =>
        <li key={key}>{uiText("ui.structure." + key)}</li>)}
    </ol>
  </>;
}

export function StructureDialog({ initial, onCommit, onClose }: {
  initial: Entry; onCommit: (entry: Entry) => void; onClose: () => void;
}) {
  const [entry, setEntry] = useState(initial);
  return <Modal title={uiText("ui.structure.title")} onClose={onClose}
    onSubmit={() => { onCommit(entry); onClose(); }} footer={<button className="primary">{uiText("ui.confirm")}</button>}>
    <StructureFields entry={entry} onChange={setEntry} />
  </Modal>;
}
