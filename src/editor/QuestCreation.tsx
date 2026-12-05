import type { Condition } from "../schema/quest";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { ResourcePicker } from "./ResourcePicker";
import { entryTarget, withResource } from "./resourceCatalog";
import { conditionChoices } from "./forms/EntryCards";

export function QuestCreation({ initial, onCommit, onClose }: {
  initial: Condition; onCommit: (condition: Condition) => void; onClose: () => void;
}) {
  const target = entryTarget(initial);
  if (target) return <ResourcePicker target={target} onClose={onClose}
    onCommit={(id, count) => onCommit(withResource(initial, id, count))} />;
  return <Modal title={uiText(conditionChoices.checkmark[1])} onClose={onClose}
    onSubmit={() => { onCommit(initial); onClose(); }} footer={<button className="primary">{uiText("确认")}</button>}>
    <p>{uiText(conditionChoices.checkmark[2])}</p>
  </Modal>;
}
