import { QuestSwitches } from "./QuestSwitches";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { questShape, shapes, type Quest } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import { IconGrid, QuestIconInput, shapeLabels } from "./Appearance";

/** The quest switches an author reaches for most, shown in the detail's "编辑 ▾" menu. */
export function QuestQuickProps({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  const [pickingIcon, setPickingIcon] = useState(false);
  return <>
    <button type="button" className="ghost" data-tour="detail-icon" onClick={() => setPickingIcon(true)}>{uiText("ui.chooseIcon")}</button>
    <QuestIconInput questId={quest.id} value={quest.icon} alternatives={quest.iconIds} choose={(icon, iconIds) => onChange({ icon, iconIds })} />
    {pickingIcon && <IconGrid value={quest.icon} alternatives={quest.iconIds ?? []} close={() => setPickingIcon(false)}
      choose={(icon, alternatives) => {
        onChange({ icon, iconIds: alternatives?.length ? alternatives : undefined });
        setPickingIcon(false);
      }} />}
    <QuestSwitches quest={quest} onChange={onChange}>
      <label className="field">{uiText("ui.visibility")}
        <MiddleSelect value={quest.visibility ?? "visible"} onChange={event => {
          const value = event.target.value as "visible" | "secret" | "hidden";
          onChange({ visibility: value === "visible" ? undefined : value });
        }}>
          <option value="visible">{uiText("ui.visible")}</option>
          <option value="secret">{uiText("ui.secretQuestionMark")}</option>
          <option value="hidden">{uiText("ui.hide")}</option>
        </MiddleSelect>
      </label>
    </QuestSwitches>
    <label className="field">{uiText("ui.shape")}
      <MiddleSelect value={questShape(quest)} onChange={event => onChange({ shape: event.target.value as Quest["shape"] })}>
        {shapes.map(shape => <option key={shape} value={shape}>{uiText(shapeLabels[shape])}</option>)}
      </MiddleSelect>
    </label>
  </>;
}
import { useState } from "react";
