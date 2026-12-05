import { useState } from "react";
import type { Condition } from "../schema/quest";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { ItemPicker } from "./ItemPicker";
import { conditionChoices } from "./forms/EntryCards";

export function QuestCreation({ initial, onCommit, onClose }: {
  initial: Condition; onCommit: (condition: Condition) => void; onClose: () => void;
}) {
  const [condition, setCondition] = useState(initial);
  return <Modal title={uiText(conditionChoices[condition.type][1])} onClose={onClose}
    onSubmit={() => { onCommit(condition); onClose(); }} footer={<button className="primary">{uiText("确认")}</button>}>
    {condition.type === "collect" && <ItemPicker value={condition.itemId} onCommit={itemId => setCondition({ ...condition, itemId })} />}
    {condition.type === "kill" && <label className="field">{uiText("实体 ID")}
      <input required value={condition.entityId} onChange={event => setCondition({ ...condition, entityId: event.target.value })} /></label>}
    {condition.type === "reach_dimension" && <label className="field">{uiText("维度")}
      <input required value={condition.dimensionId} onChange={event => setCondition({ ...condition, dimensionId: event.target.value })} /></label>}
    {condition.type === "reach_biome" && <label className="field">{uiText("群系")}
      <input required value={condition.biomeId} onChange={event => setCondition({ ...condition, biomeId: event.target.value })} /></label>}
    {"count" in condition && <label className="field">{uiText("数量")}
      <input required type="number" min={1} value={condition.count} onChange={event => setCondition({ ...condition, count: Number(event.target.value) })} /></label>}
    {condition.type === "checkmark" && <p>{uiText(conditionChoices.checkmark[2])}</p>}
  </Modal>;
}
