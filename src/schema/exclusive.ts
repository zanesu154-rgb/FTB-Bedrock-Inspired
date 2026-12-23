import { thresholdMet } from "./dependencies";
import type { Campaign, Chapter, LockedProgress, Quest } from "./quest";

/** "Choose only one" quests, docs/spec/exclusive-quests.md. */
export const EXCLUSIVE_LIMIT = 8;

/** Quests by group, in project order. A group with one member restricts nothing and is left out. */
export function exclusiveGroups(campaign: Campaign, all = false): Map<string, Quest[]> {
  const groups = new Map<string, Quest[]>();
  for (const quest of campaign.quests) {
    if (!quest.exclusiveGroup) continue;
    const members = groups.get(quest.exclusiveGroup);
    if (members) members.push(quest);
    else groups.set(quest.exclusiveGroup, [quest]);
  }
  if (!all) for (const [id, members] of groups) if (members.length < 2) groups.delete(id);
  return groups;
}

/** The other quests of the same group. */
export function exclusivePeers(campaign: Campaign, quest: Quest): Quest[] {
  return quest.exclusiveGroup
    ? campaign.quests.filter(entry => entry.id !== quest.id && entry.exclusiveGroup === quest.exclusiveGroup) : [];
}

const orderedChapters = (campaign: Campaign) => [...campaign.chapters].sort((a, b) => a.order - b.order);

export type ClosedRoutes = { quests: Set<string>; chapters: Set<string> };

/** Mirrors closedRoutes in public/template/Quests_BP/scripts/progress/store.js. */
export function closedRoutes(campaign: Campaign, done: (id: string) => boolean): ClosedRoutes {
  const closed: ClosedRoutes = { quests: new Set(), chapters: new Set() };
  const queue: string[] = [];
  const close = (quest: Quest) => {
    if (closed.quests.has(quest.id) || done(quest.id)) return;
    closed.quests.add(quest.id);
    queue.push(quest.id);
  };
  for (const members of exclusiveGroups(campaign).values()) {
    if (members.some(quest => done(quest.id))) members.forEach(close);
  }
  const reachable = (id: string) => !closed.quests.has(id);
  for (const id of queue) {
    for (const quest of campaign.quests) {
      if (quest.deps.includes(id) && !thresholdMet(quest.deps, quest.depMode ?? "all", quest.depCount, reachable)) close(quest);
    }
    for (const chapter of campaign.chapters) {
      const rule = chapter.requires;
      if (!rule || !("quests" in rule) || !rule.quests.includes(id) || closed.chapters.has(chapter.id) ||
        thresholdMet(rule.quests, rule.mode, undefined, reachable)) continue;
      closed.chapters.add(chapter.id);
      campaign.quests.filter(quest => quest.chapterId === chapter.id).forEach(close);
    }
  }
  return closed;
}

/** Every quest that some choice can close. May include a few that always keep another way in. */
export function closableQuests(campaign: Campaign): Set<string> {
  const result = new Set<string>();
  const queue: string[] = [];
  const add = (id: string) => { if (!result.has(id)) { result.add(id); queue.push(id); } };
  for (const members of exclusiveGroups(campaign).values()) for (const { id } of members) add(id);
  for (const id of queue) {
    for (const quest of campaign.quests) if (quest.deps.includes(id)) add(quest.id);
    for (const chapter of campaign.chapters) {
      if (!chapter.requires || !("quests" in chapter.requires) || !chapter.requires.quests.includes(id)) continue;
      for (const quest of campaign.quests) if (quest.chapterId === chapter.id) add(quest.id);
    }
  }
  return result;
}

type Required = { quests: Map<string, Set<string>>; chapters: Map<string, Set<string>> };
const requiredCache = new WeakMap<Campaign, Required>();

/** The quests that must be finished before a quest can be, or before a chapter opens, whichever way the player goes. */
export function requiredQuests(campaign: Campaign): Required {
  const cached = requiredCache.get(campaign);
  if (cached) return cached;
  const result: Required = { quests: new Map(), chapters: new Map() };
  const byId = new Map(campaign.quests.map(quest => [quest.id, quest]));
  const ordered = orderedChapters(campaign);
  const grouped = new Set([...exclusiveGroups(campaign).values()].flat().map(quest => quest.id));
  const active = new Set<string>();
  // An entry is required when too few of the prerequisites avoid it.
  const threshold = (ids: readonly string[], mode: Quest["depMode"], count: number | undefined) => {
    const ways = [...new Set(ids)].filter(id => byId.has(id)).map(id => new Set([id, ...questNeeds(byId.get(id)!)]));
    const needed = mode === "count" ? count ?? 1 : mode === "any" ? 1 : ways.length;
    const seen = new Map<string, number>();
    for (const way of ways) for (const id of way) seen.set(id, (seen.get(id) ?? 0) + 1);
    return [...seen].filter(([, times]) => ways.length - times < needed).map(([id]) => id);
  };
  function chapterNeeds(chapter: Chapter | undefined): Set<string> {
    if (!chapter?.requires) return new Set();
    const known = result.chapters.get(chapter.id);
    if (known) return known;
    const key = `c:${chapter.id}`;
    if (active.has(key)) return new Set();
    active.add(key);
    let needs = new Set<string>();
    if ("quests" in chapter.requires) needs = new Set(threshold(chapter.requires.quests, chapter.requires.mode, undefined));
    else {
      const previous = ordered[ordered.indexOf(chapter) - 1];
      const before = chapterNeeds(previous);
      // A chapter on a route that can close is skipped, so nothing in it is certain.
      if (previous && ![...before].some(id => grouped.has(id))) {
        needs = new Set(before);
        for (const quest of campaign.quests) {
          if (quest.chapterId !== previous.id || quest.optional || grouped.has(quest.id)) continue;
          const own = questNeeds(quest);
          if ([...own].some(id => grouped.has(id))) continue;
          needs.add(quest.id);
          for (const id of own) needs.add(id);
        }
      }
    }
    active.delete(key);
    result.chapters.set(chapter.id, needs);
    return needs;
  }
  function questNeeds(quest: Quest): Set<string> {
    const known = result.quests.get(quest.id);
    if (known) return known;
    const key = `q:${quest.id}`;
    if (active.has(key)) return new Set();
    active.add(key);
    const needs = new Set([...threshold(quest.deps, quest.depMode ?? "all", quest.depCount),
      ...chapterNeeds(campaign.chapters.find(chapter => chapter.id === quest.chapterId))]);
    active.delete(key);
    result.quests.set(quest.id, needs);
    return needs;
  }
  for (const quest of campaign.quests) questNeeds(quest);
  for (const chapter of campaign.chapters) chapterNeeds(chapter);
  requiredCache.set(campaign, result);
  return result;
}

/** Two quests of one group that both have to be done, so the owner can never be finished. */
export function exclusiveConflict(campaign: Campaign, needs: ReadonlySet<string>, prerequisites?: Pick<Quest, "deps" | "depMode" | "depCount">): [Quest, Quest] | undefined {
  const byId = new Map(campaign.quests.map(quest => [quest.id, quest]));
  const groups = exclusiveGroups(campaign);
  const first = new Map<string, Quest>();
  for (const id of needs) {
    const quest = byId.get(id);
    if (!quest?.exclusiveGroup || !groups.has(quest.exclusiveGroup)) continue;
    const other = first.get(quest.exclusiveGroup);
    if (other) return [other, quest];
    first.set(quest.exclusiveGroup, quest);
  }
  if (prerequisites?.depMode !== "count") return;
  // "Any 2" of three routes: no single route is required, yet only one of them can ever be done.
  const usable = new Map<string, Quest>();
  let pair: [Quest, Quest] | undefined;
  let available = 0;
  for (const id of new Set(prerequisites.deps)) {
    const quest = byId.get(id);
    if (!quest) continue;
    const group = quest.exclusiveGroup && groups.has(quest.exclusiveGroup) ? quest.exclusiveGroup : undefined;
    const taken = group && usable.get(group);
    if (taken) { pair ??= [taken, quest]; continue; }
    if (group) usable.set(group, quest);
    available++;
  }
  return available < (prerequisites.depCount ?? 1) ? pair : undefined;
}

/**
 * Progress before unlocking that branches force: a route only counts once it is reachable, and what
 * follows a route may remember progress but not finish early (docs/spec/exclusive-quests.md §6).
 */
export function exclusiveLockedProgress(campaign: Campaign, quest: Quest, chosen: LockedProgress): LockedProgress | undefined {
  const groups = exclusiveGroups(campaign);
  if (!groups.size) return;
  if (quest.exclusiveGroup && groups.has(quest.exclusiveGroup)) return "afterUnlock";
  if (chosen !== "complete") return;
  const routes = new Set([...groups.values()].flat().map(entry => entry.id));
  return [...requiredQuests(campaign).quests.get(quest.id) ?? []].some(id => routes.has(id)) ? "remember" : undefined;
}

/** Drops the marker from groups that a deletion or removal left with one member. */
export function tidyExclusiveGroups<T extends { campaigns: Campaign[] }>(config: T): T {
  let changed = false;
  const campaigns = config.campaigns.map(campaign => {
    if (!campaign.quests.some(quest => quest.exclusiveGroup)) return campaign;
    const groups = exclusiveGroups(campaign);
    if (campaign.quests.every(quest => !quest.exclusiveGroup || groups.has(quest.exclusiveGroup))) return campaign;
    changed = true;
    return { ...campaign, quests: campaign.quests.map(quest => {
      if (!quest.exclusiveGroup || groups.has(quest.exclusiveGroup)) return quest;
      const { exclusiveGroup: _, ...rest } = quest;
      return rest as Quest;
    }) };
  });
  return changed ? { ...config, campaigns } : config;
}

/** An unused group id. Authors never see it. */
export function newExclusiveGroup(campaign: Campaign, reserved: Iterable<string> = []): string {
  const used = new Set([...campaign.quests.map(quest => quest.exclusiveGroup), ...reserved]);
  let n = 1;
  while (used.has(`route_${n}`)) n++;
  return `route_${n}`;
}
