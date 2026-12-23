import { exclusiveLockedProgress } from "./exclusive";
import type { Campaign, Chapter, LockedProgress, Quest } from "./quest";

export function effectiveLockedProgress(campaign: Campaign, quest?: Quest, chapter?: Chapter): LockedProgress {
  const chosen = chosenLockedProgress(campaign, quest, chapter);
  return quest && exclusiveLockedProgress(campaign, quest, chosen) || chosen;
}

/** What the author picked, before branches limit it. */
export function chosenLockedProgress(campaign: Campaign, quest?: Quest, chapter?: Chapter): LockedProgress {
  if (quest?.lockedProgress) return quest.lockedProgress;
  const owner = chapter ?? campaign.chapters.find(entry => entry.id === quest?.chapterId);
  if (owner?.lockedProgress) return owner.lockedProgress;
  return campaign.lockedProgress ?? "complete";
}

export function lockedProgressSource(campaign: Campaign, quest?: Quest, chapter?: Chapter): "quest" | "chapter" | "campaign" {
  if (quest?.lockedProgress) return "quest";
  const owner = chapter ?? campaign.chapters.find(entry => entry.id === quest?.chapterId);
  if (owner?.lockedProgress) return "chapter";
  return "campaign";
}
