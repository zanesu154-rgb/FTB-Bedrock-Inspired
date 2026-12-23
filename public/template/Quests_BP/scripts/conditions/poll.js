import { startPolling as startCore, clearPollState as clearCore } from "./pollCore.js";
import { registerPollers } from "../generated/pollers.js";
import { unlocked } from "../progress/store.js";

export function clearPollState(playerId) { clearCore(playerId); }

// Only new visits count for repeats, bounties and afterUnlock. Actual credit
// (including remembered progress) stays in completeCondition.
export function pollEligibility(scope, campaign, quest, snapshot) {
  if (campaign.missingAddons?.(quest.chapterId)?.length) return "skip"; // @addons
  if (snapshot.closed?.(quest.id)) return "skip"; // @exclusive
  const mode = quest.lockedProgress
    ?? campaign.chapters?.find(chapter => chapter.id === quest.chapterId)?.lockedProgress
    ?? campaign.lockedProgress;
  if (mode !== "afterUnlock" && !scope.bountyRecord && !(snapshot.record(quest.id).cycle > 0)) return "reuse";
  return unlocked(scope, campaign, quest, snapshot) ? "fresh" : "skip";
}

let started = false;
export function startPolling() {
  if (started) return;
  const extensions = new Map();
  registerPollers((name, start) => extensions.set(name, start));
  started = true;
  startCore();
  for (const start of extensions.values()) start(pollEligibility);
}
