import type { Quest } from "./quest";

/** Adding any quest in this set as a prerequisite of targetId would introduce a cycle. */
export function blockedPrerequisites(quests: readonly Pick<Quest, "id" | "deps">[], targetId: string) {
  const dependents = new Map<string, string[]>();
  for (const quest of quests) {
    for (const dep of quest.deps) {
      const next = dependents.get(dep);
      if (next) next.push(quest.id);
      else dependents.set(dep, [quest.id]);
    }
  }
  const blocked = new Set([targetId]);
  const pending = [targetId];
  while (pending.length) {
    const id = pending.pop()!;
    for (const dependent of dependents.get(id) ?? []) {
      if (blocked.has(dependent)) continue;
      blocked.add(dependent);
      pending.push(dependent);
    }
  }
  return blocked;
}
