import type { Condition } from "../schema/quest";
import { BuildDialog } from "./forms/BuildFields";
import { StructureDialog } from "./forms/StructureFields";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { ResourcePicker } from "./ResourcePicker";
import { entryTarget, withResource } from "./resourceCatalog";
import { conditionChoices } from "./forms/EntryCards";

export function QuestCreation({ initial, onCommit, onClose }: {
  initial: Condition; onCommit: (condition: Condition) => void; onClose: () => void;
}) {
  if (initial.type === "enter_structure") return <StructureDialog initial={initial} onCommit={onCommit} onClose={onClose} />;
  if (initial.type === "build_structure") return <BuildDialog initial={initial} onCommit={onCommit} onClose={onClose} />;
  const target = entryTarget(initial);
  if (target) return <ResourcePicker target={target} onClose={onClose}
    onCommit={(id, count, alternatives) => onCommit(withResource(initial, id, count, alternatives))} />;
  const [, title, help] = conditionChoices[initial.type];
  return <Modal title={uiText(title)} onClose={onClose}
    onSubmit={() => { onCommit(initial); onClose(); }} footer={<button className="primary">{uiText("ui.confirm")}</button>}>
    <p>{uiText(help)}</p>
  </Modal>;
}
