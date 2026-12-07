import type { PageVisibilityMode, QuestVisibility } from "../schema/quest";

export type VisibilityQuest = {
  id: string;
  deps: readonly string[];
  visibility?: QuestVisibility;
};

export type VisibilitySnapshot = {
  complete: (id: string) => boolean;
  unlocked: (id: string) => boolean;
  questsById: ReadonlyMap<string, VisibilityQuest>;
};

/** Mirrors public/template/Quests_BP/scripts/progress/store.js questVisibility. */
export function questVisibility(
  quest: VisibilityQuest | undefined,
  snapshot: VisibilitySnapshot,
  page?: { visibilityMode?: PageVisibilityMode },
): QuestVisibility {
  if (!quest) return "hidden";
  if (snapshot.complete(quest.id)) return "visible";
  const own: QuestVisibility = quest.visibility ?? "visible";
  const open = snapshot.unlocked(quest.id);
  const mode: PageVisibilityMode = page?.visibilityMode ?? "all";
  if (mode !== "lookahead") {
    return own === "visible" || open ? "visible" : own;
  }
  if (own === "hidden" && !open) return "hidden";
  if (!quest.deps.length) return own === "secret" && !open ? "secret" : "visible";
  const blocked = (node: VisibilityQuest) =>
    (node.visibility ?? "visible") === "hidden" && !snapshot.complete(node.id) && !snapshot.unlocked(node.id);
  let reached = false;
  for (const parentId of quest.deps) {
    if (snapshot.complete(parentId)) { reached = true; break; }
    const parent = snapshot.questsById.get(parentId);
    if (!parent || blocked(parent)) continue;
    for (const grandId of parent.deps) {
      if (snapshot.complete(grandId)) { reached = true; break; }
    }
    if (reached) break;
  }
  if (!reached) return "hidden";
  return own === "secret" && !open ? "secret" : "visible";
}
