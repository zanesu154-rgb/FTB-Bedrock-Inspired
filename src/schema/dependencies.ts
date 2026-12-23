import type { Campaign, Chapter, Quest } from "./quest";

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

export function thresholdMet(ids: readonly string[], mode: "all" | "any" | "count", count: number | undefined, done: (id: string) => boolean) {
  const unique = [...new Set(ids)];
  const needed = mode === "count" ? count ?? Infinity : mode === "any" ? Math.min(1, unique.length) : unique.length;
  return unique.filter(done).length >= needed;
}

export function chapterAvailable(campaign: Campaign, chapter: Chapter, done: (id: string) => boolean, seen = new Set<string>(), closed?: { quests: ReadonlySet<string>; chapters: ReadonlySet<string> }): boolean {
  if (!chapter.requires) return true;
  if ("quests" in chapter.requires) return thresholdMet(chapter.requires.quests, chapter.requires.mode, undefined, done);
  if (seen.has(chapter.id)) return false;
  seen.add(chapter.id);
  const ordered = [...campaign.chapters].sort((a, b) => a.order - b.order);
  const before = ordered.slice(0, ordered.findIndex(value => value.id === chapter.id));
  const previous = before.filter(value => !closed?.chapters.has(value.id)).at(-1);
  if (!previous) return before.length > 0;
  return Boolean(chapterAvailable(campaign, previous, done, seen, closed) &&
    campaign.quests.filter(quest => quest.chapterId === previous.id && !quest.optional && !closed?.quests.has(quest.id)).every(quest => done(quest.id)));
}

export function deadlockPath(campaign: Campaign, startingQuest?: string): string[] | undefined {
  const complete = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const quest of campaign.quests) {
      if (complete.has(quest.id)) continue;
      const chapter = campaign.chapters.find(value => value.id === quest.chapterId);
      if (chapter && chapterAvailable(campaign, chapter, id => complete.has(id)) &&
          thresholdMet(quest.deps, quest.depMode ?? "all", quest.depCount, id => complete.has(id))) {
        complete.add(quest.id);
        changed = true;
      }
    }
  }
  const graph = new Map<string, string[]>();
  const ordered = [...campaign.chapters].sort((a, b) => a.order - b.order);
  for (const [index, chapter] of ordered.entries()) {
    if (chapterAvailable(campaign, chapter, id => complete.has(id))) continue;
    const requires = chapter.requires;
    const previous = ordered[index - 1];
    graph.set(`c:${chapter.id}`, requires && "quests" in requires
      ? requires.quests.filter(id => !complete.has(id)).map(id => `q:${id}`)
      : previous ? [`c:${previous.id}`, ...campaign.quests.filter(q => q.chapterId === previous.id && !q.optional && !complete.has(q.id)).map(q => `q:${q.id}`)] : []);
  }
  for (const quest of campaign.quests) {
    if (complete.has(quest.id)) continue;
    const deps = thresholdMet(quest.deps, quest.depMode ?? "all", quest.depCount, id => complete.has(id)) ? [] : quest.deps
      .filter(id => !complete.has(id)).map(id => `q:${id}`);
    graph.set(`q:${quest.id}`, [...deps, `c:${quest.chapterId}`]);
  }
  const visited = new Set<string>();
  if (startingQuest !== undefined) {
    const start = `q:${startingQuest}`;
    const seek = (id: string, path: string[]): string[] | undefined => {
      if (id === start) return [...path, start];
      if (visited.has(id)) return;
      visited.add(id);
      for (const next of graph.get(id) ?? []) {
        const match = seek(next, [...path, id]);
        if (match) return match;
      }
    };
    for (const next of graph.get(start) ?? []) {
      const match = seek(next, [start]);
      if (match) return match;
    }
    return;
  }
  function visit(id: string, path: string[]): string[] | undefined {
    const index = path.indexOf(id);
    if (index >= 0) return [...path.slice(index), id];
    if (visited.has(id)) return;
    visited.add(id);
    for (const next of graph.get(id) ?? []) {
      const cycle = visit(next, [...path, id]);
      if (cycle) return cycle;
    }
  }
  for (const id of graph.keys()) {
    const cycle = visit(id, []);
    if (cycle) return cycle;
  }
}
