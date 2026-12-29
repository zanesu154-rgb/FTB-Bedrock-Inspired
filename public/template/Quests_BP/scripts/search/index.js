import { chapterForScope, createProgressSnapshot, questVisibility, rollAllRepeatables, scopeFor, stateFor } from "../progress/store.js";
import { searchTexts } from "../generated/search.js";
import { questCounts } from "../ui/pins.js";

// Finds quests by name, chapter or what they ask for (docs/spec/ingame-search.md).
export const RANGES = ["all", "claimable", "active", "unfinished"];
const inRange = { all: () => true, claimable: state => state === "claimable", active: state => state === "active",
  unfinished: state => state === "active" || state === "locked" };

const pageOf = (campaign, quest) => campaign.chapters.find(entry => entry.id === quest.chapterId)?.pages?.find(entry => entry.id === quest.pageId);

/** Only what the book itself would name: no hidden or secret quests, and no chapters that are not shown yet. */
function shown(campaign, scope, snapshot, quest) {
  if (campaign.missingAddons?.(quest.chapterId)?.length) return false;
  const chapter = campaign.chapters.find(entry => entry.id === quest.chapterId);
  if (!chapter || chapter.hiddenUntilUnlocked && !chapterForScope(scope, campaign, chapter, snapshot)) return false;
  return questVisibility(quest, snapshot, pageOf(campaign, quest)) === "visible";
}

/** 0: the name has every word, 1: the name with its chapter, 2: also what the quest asks for. */
function rank(words, name, chapter, rest) {
  if (words.every(word => name.includes(word))) return 0;
  if (words.every(word => name.includes(word) || chapter.includes(word))) return 1;
  return words.every(word => name.includes(word) || chapter.includes(word) || rest.includes(word)) ? 2 : undefined;
}

/** The chapters a player can open now, with their progress: { campaign, chapter, done, total }. */
export function openChapters(player, campaigns) {
  return [...campaigns.values()].flatMap(campaign => {
    const scope = scopeFor(player, campaign);
    if (!scope) return [];
    const snapshot = createProgressSnapshot(scope, campaign);
    return campaign.chapters.filter(chapter => !campaign.missingAddons?.(chapter.id)?.length && chapterForScope(scope, campaign, chapter, snapshot))
      .map(chapter => ({ campaign, chapter, ...snapshot.progress(chapter.id) }));
  });
}

/** Every match of all series, or of one chapter of openChapters, best first: { campaign, quest, state }. `teamless` when a series needs a team first. */
export function findQuests(player, campaigns, query, range = "all", within) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groups = [[], [], []];
  let teamless = false;
  for (const campaign of within ? [within.campaign] : campaigns.values()) {
    const scope = scopeFor(player, campaign);
    if (!scope) { teamless = true; continue; }
    const texts = searchTexts[campaign.id] ?? {};
    const snapshot = createProgressSnapshot(scope, campaign);
    let rolled = false;
    for (const chapter of within ? [within.chapter] : campaign.chapters) for (const quest of campaign.quests) {
      if (quest.chapterId !== chapter.id) continue;
      const [name = "", rest = ""] = texts.quests?.[quest.id] ?? [];
      const group = rank(words, /*@edit*/quest.edited?.title ? quest.titleKey.toLowerCase() : /*@end*/name, texts.chapters?.[chapter.id] ?? "", rest);
      if (group === undefined || !shown(campaign, scope, snapshot, quest)) continue;
      if (!rolled) { rolled = true; rollAllRepeatables(scope, campaign, campaign.quests, snapshot); }
      const state = stateFor(scope, campaign, quest, undefined, snapshot);
      if (inRange[range](state)) groups[group].push({ campaign, quest, state });
    }
  }
  return { rows: groups.flat(), teamless };
}

/** What the player sees after choosing a match, read again because time may have passed. */
export function describeQuest(player, campaign, quest) {
  const scope = scopeFor(player, campaign);
  if (!scope) return undefined;
  const snapshot = createProgressSnapshot(scope, campaign);
  if (!shown(campaign, scope, snapshot, quest)) return undefined;
  const state = stateFor(scope, campaign, quest, undefined, snapshot);
  const chapter = campaign.chapters.find(entry => entry.id === quest.chapterId);
  const open = chapterForScope(scope, campaign, chapter, snapshot);
  const counts = questCounts(player, quest, snapshot.record(quest.id));
  // The quests before this one, or before its chapter, that the player may know about.
  const before = [...new Set([...quest.deps, ...(open ? [] : chapter.requires?.quests ?? [])])]
    .map(id => campaign.questsById.get(id)).filter(other => other && shown(campaign, scope, snapshot, other))
    .map(other => ({ quest: other, state: stateFor(scope, campaign, other, undefined, snapshot) }));
  return { state, chapter, open, counts, before, needs: state === "locked" ? needsOf(campaign, scope, snapshot, quest, chapter, open) : undefined };
}

/** What still keeps a quest closed: { kind, count, titles }. A secret quest has no title here. */
function needsOf(campaign, scope, snapshot, quest, chapter, open) {
  if (snapshot.closed?.(quest.id)) return { kind: "route", titles: [] };
  if (snapshot.forced?.(quest.id) === "locked" || snapshot.forcedChapter?.(chapter.id) === "locked") return { kind: "admin", titles: [] };
  const rule = open ? { quests: quest.deps, mode: quest.depMode ?? "all", count: quest.depCount } : chapter.requires;
  if (!rule?.quests) {
    const index = campaign.chapters.indexOf(chapter);
    const before = campaign.chapters.slice(0, index).reverse().find(entry => !campaign.missingAddons?.(entry.id)?.length);
    return { kind: "chapter", titles: before ? [before.titleKey] : [] };
  }
  const done = snapshot.prerequisite ?? snapshot.complete;
  const missing = [...new Set(rule.quests)].filter(id => !done(id));
  const titles = [];
  for (const id of missing) {
    const other = campaign.questsById.get(id);
    if (!other) continue;
    if (shown(campaign, scope, snapshot, other)) titles.push(other.titleKey);
    else if (questVisibility(other, snapshot, pageOf(campaign, other)) === "secret") titles.push(undefined);
  }
  const met = new Set(rule.quests).size - missing.length;
  return { kind: rule.mode === "any" ? "any" : rule.mode === "count" ? "count" : "all",
    count: Math.max(1, (rule.count ?? 1) - met), titles };
}
