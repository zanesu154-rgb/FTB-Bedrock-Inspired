import type { ReactNode } from "react";
import type { Quest } from "../../schema/quest";
import { publicUrl } from "../../publicUrl";
import { uiText } from "../../ui/siteLanguage";
import { Switch } from "../../ui/Switch";
import { CooldownField } from "./CooldownField";
import { ClaimExclusion } from "./ClaimExclusion";

export function QuestSwitches({ quest, onChange, children }: {
  quest: Quest;
  onChange: (patch: Partial<Quest>) => void;
  children: ReactNode;
}) {
  return <>
    <Switch checked={Boolean(quest.optional)}
      icon={<img src={publicUrl("skin/vanilla/trade_icon.png")} alt="" />}
      onChange={enabled => onChange({ optional: enabled || undefined })}>{uiText("ui.optionalQuest")}</Switch>
    {children}
    <Switch checked={Boolean(quest.repeatable)}
      icon={<img src={publicUrl("skin/vanilla/refresh_hover.png")} alt="" />}
      onChange={enabled => onChange({ repeatable: enabled ? { cooldownSec: 300 } : undefined })}>{uiText("ui.repeatable")}</Switch>
    {quest.repeatable && <div className="field-indent"><CooldownField key={quest.id} cooldownSec={quest.repeatable.cooldownSec}
      onChange={cooldownSec => onChange({ repeatable: { cooldownSec } })} /></div>}
    <Switch checked={Boolean(quest.autoClaim)} onChange={enabled => onChange({ autoClaim: enabled || undefined })}>
      {uiText("ui.autoClaim")}
    </Switch>
    <ClaimExclusion quests={[quest]} change={enabled => onChange({ excludeFromClaimAll: enabled ? true : undefined })} />
  </>;
}
