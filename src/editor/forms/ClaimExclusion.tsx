import { Switch } from "../../ui/Switch";
import type { Quest } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import { Caption } from "./Field";

export function ClaimExclusion({ quests, change }: { quests: Quest[]; change: (enabled: boolean) => void }) {
  const count = quests.filter(q => q.excludeFromClaimAll).length;
  return <>
    {quests.length === 1 ? <Switch checked={count === 1} onChange={change}>{uiText("ui.excludeFromClaimAll")}</Switch> : <label className="field-check">
      <input type="checkbox" checked={count > 0 && count === quests.length}
        ref={el => { if (el) el.indeterminate = count > 0 && count < quests.length; }}
        onChange={event => change(event.target.checked)} />
      <span>{uiText("ui.excludeFromClaimAll")}</span>
    </label>}
    <Caption text="ui.claimInDetail" />
  </>;
}
