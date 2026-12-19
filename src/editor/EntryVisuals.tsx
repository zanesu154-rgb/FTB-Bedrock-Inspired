import { compactCount } from "../export/compactCount";
import { publicUrl } from "../publicUrl";
import type { Condition } from "../schema/quest";

export function conditionProgressText(entry: Condition, complete = false) {
  const count = "count" in entry ? entry.count : entry.type === "scoreboard" ? entry.min : 1;
  return `${compactCount(complete ? count : 0)}/${compactCount(count)}`;
}

export function EntryPlus() {
  return <img src={publicUrl("skin/ui/detail_plus.png")} width={16} height={16} alt="" draggable={false} />;
}
