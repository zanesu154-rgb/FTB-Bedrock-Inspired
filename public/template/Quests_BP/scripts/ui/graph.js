/** @param {string} from @param {string} to */
export function dependencyState(from, to) {
  const completed = state => state === "complete" || state === "claimable";
  if (completed(from) && completed(to)) return "complete";
  if (from === "locked" || to === "locked") return "locked";
  return "active";
}
