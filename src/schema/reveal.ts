import type { Quest } from "./quest";

export const REVEAL_LIMIT = 16;

export function revealIds(quest: Quest) {
  return quest.reveal?.quests ?? (quest.revealEmpty ? [] : quest.deps);
}

export function separateReveal(quest: Quest) {
  return quest.visibility === "hidden" || quest.visibility === "secret";
}

/** Equal sets inherit deps. The editor alone distinguishes explicitly
 * unchecking every display box from inheriting the unlock group. */
export function withGroups(quest: Quest, deps: string[], display: string[]): Quest {
  const next = { ...quest, deps };
  delete next.reveal;
  delete next.revealEmpty;
  if (deps.length !== display.length || !display.every(id => deps.includes(id))) {
    if (display.length) next.reveal = { quests: display };
    else next.revealEmpty = true;
  }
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
  return withGroups(quest, remap(quest.deps), remap(revealIds(quest)));
}
