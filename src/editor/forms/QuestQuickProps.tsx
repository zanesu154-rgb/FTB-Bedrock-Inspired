import { Switch } from "../../ui/Switch";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { ClaimExclusion } from "./ClaimExclusion";
import { questShape, shapes, type Quest } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import { IconGrid, QuestIconInput, shapeLabels } from "./Appearance";
import { CooldownField } from "./CooldownField";

/** The quest switches an author reaches for most, shown in the detail's "编辑 ▾" menu. */
export function QuestQuickProps({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  const [pickingIcon, setPickingIcon] = useState(false);
  return <>
    <button type="button" className="ghost" data-tour="detail-icon" onClick={() => setPickingIcon(true)}>{uiText("ui.chooseIcon")}</button>
    <QuestIconInput value={quest.icon} alternatives={quest.iconIds} choose={(icon, iconIds) => onChange({ icon, iconIds })} />
    {pickingIcon && <IconGrid value={quest.icon} alternatives={quest.iconIds ?? []} close={() => setPickingIcon(false)}
      choose={(icon, alternatives) => {
        onChange({ icon, iconIds: alternatives?.length ? alternatives : undefined });
        setPickingIcon(false);
      }} />}
    <Switch checked={Boolean(quest.optional)} onChange={enabled => onChange({ optional: enabled || undefined })}>
      {uiText("ui.optionalQuest")}
    </Switch>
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
    <Switch checked={Boolean(quest.repeatable)} onChange={enabled => onChange({ repeatable: enabled ? { cooldownSec: 300 } : undefined })}>
      {uiText("ui.repeatable")}
    </Switch>
    {quest.repeatable && <div className="field-indent"><CooldownField key={quest.id} cooldownSec={quest.repeatable.cooldownSec}
      onChange={cooldownSec => onChange({ repeatable: { cooldownSec } })} /></div>}
    <Switch checked={Boolean(quest.autoClaim)} onChange={enabled => onChange({ autoClaim: enabled || undefined })}>
      {uiText("ui.autoClaim")}
    </Switch>
    <ClaimExclusion quests={[quest]} change={enabled => onChange({ excludeFromClaimAll: enabled ? true : undefined })} />
    <label className="field">{uiText("ui.shape")}
      <MiddleSelect value={questShape(quest)} onChange={event => onChange({ shape: event.target.value as Quest["shape"] })}>
        {shapes.map(shape => <option key={shape} value={shape}>{uiText(shapeLabels[shape])}</option>)}
      </MiddleSelect>
    </label>
  </>;
}
import { useState } from "react";
