import type { Quest } from "./quest";

export const REVEAL_LIMIT = 16;

export function revealIds(quest: Quest) {
  return quest.reveal?.quests ?? (quest.revealEmpty ? [] : quest.deps);
}

export function separateReveal(quest: Quest) {
  return quest.visibility === "hidden" || quest.visibility === "secret";
}

export type RevealMode = NonNullable<Quest["reveal"]>["mode"];

export function revealGroup(deps: string[], display: string[], mode?: RevealMode): Quest["reveal"] {
  if (!display.length) return undefined;
  if (mode === undefined && deps.length === display.length && display.every(id => deps.includes(id))) return undefined;
  return mode === undefined ? { quests: display } : { quests: display, mode };
}

/** Equal sets inherit deps only in follow mode. The editor alone distinguishes explicitly
 * unchecking every display box from inheriting the unlock group. */
export function withGroups(quest: Quest, deps: string[], display: string[]): Quest {
  const next = { ...quest, deps };
  delete next.reveal;
  delete next.revealEmpty;
  const group = revealGroup(deps, display, quest.reveal?.mode);
  if (group) next.reveal = group;
  else if (!display.length && deps.length) next.revealEmpty = true;
  if (next.depMode === "count" && next.depCount && next.depCount > deps.length) {
    if (deps.length) next.depCount = deps.length;
    else {
      delete next.depCount;
      delete next.depMode;
    }
  }
  return next;
}

export function remapGroups(quest: Quest, map: (id: string) => string | undefined) {
  const remap = (ids: string[]) => ids.flatMap(id => map(id) ?? []);
  const next = withGroups(quest, remap(quest.deps), remap(revealIds(quest)));
  if (!quest.related?.quests) return next;
  const { quests, ...related } = quest.related;
  const kept = [...new Set(remap(quests))];
  return { ...next, related: { ...related, ...(kept.length ? { quests: kept } : {}) } };
}
