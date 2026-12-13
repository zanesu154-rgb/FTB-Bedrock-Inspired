import { questShape, shapes, type Quest } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import { IconGrid, shapeLabels } from "./Appearance";
import { CooldownField } from "./CooldownField";

/** The quest switches an author reaches for most, shown in the detail's "编辑 ▾" menu. */
export function QuestQuickProps({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  const [pickingIcon, setPickingIcon] = useState(false);
  return <>
    <button type="button" className="ghost" data-tour="detail-icon" onClick={() => setPickingIcon(true)}>{uiText("选择图标")}</button>
    {pickingIcon && <IconGrid value={quest.icon} alternatives={quest.iconIds ?? []} close={() => setPickingIcon(false)}
      choose={(icon, alternatives) => {
        onChange({ icon, iconIds: alternatives?.length ? alternatives : undefined });
        setPickingIcon(false);
      }} />}
    <label className="field-check"><input type="checkbox" checked={Boolean(quest.optional)}
      onChange={event => onChange({ optional: event.target.checked || undefined })} />
      <span>{uiText("可选任务")}</span></label>
    <label className="field">{uiText("可见性")}
      <select value={quest.visibility ?? "visible"} onChange={event => {
        const value = event.target.value as "visible" | "secret" | "hidden";
        onChange({ visibility: value === "visible" ? undefined : value });
      }}>
        <option value="visible">{uiText("普通可见")}</option>
        <option value="secret">{uiText("保密（问号框）")}</option>
        <option value="hidden">{uiText("隐藏")}</option>
      </select>
    </label>
    <label className="field-check"><input type="checkbox" checked={Boolean(quest.repeatable)}
      onChange={event => onChange({ repeatable: event.target.checked ? { cooldownSec: 300 } : undefined })} />
      <span>{uiText("可重复")}</span></label>
    {quest.repeatable && <div className="field-indent"><CooldownField key={quest.id} cooldownSec={quest.repeatable.cooldownSec}
      onChange={cooldownSec => onChange({ repeatable: { cooldownSec } })} /></div>}
    <label className="field-check"><input type="checkbox" checked={Boolean(quest.autoClaim)}
      onChange={event => onChange({ autoClaim: event.target.checked || undefined })} />
      <span>{uiText("自动领奖")}</span></label>
    <label className="field">{uiText("形状")}
      <select value={questShape(quest)} onChange={event => onChange({ shape: event.target.value as Quest["shape"] })}>
        {shapes.map(shape => <option key={shape} value={shape}>{uiText(shapeLabels[shape])}</option>)}
      </select>
    </label>
  </>;
}
import { useState } from "react";
