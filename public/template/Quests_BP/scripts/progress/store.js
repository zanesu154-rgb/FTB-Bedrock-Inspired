import { world } from "@minecraft/server";

const prefix = "tzgq:v1:";
const busy = new Set();
const bytes = value => [...value].reduce((size, character) => {
  const code = character.codePointAt(0);
  return size + (code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4);
}, 0);
const object = value => value && typeof value === "object" && !Array.isArray(value);
const intent = entry => object(entry) && entry.state === "pending" &&
  typeof entry.player === "string" && Number.isFinite(entry.at);
const recordValid = record => Number.isSafeInteger(record.revision) && record.revision >= 0 &&
  typeof record.complete === "boolean" && object(record.conditions) && object(record.rewards) &&
  (record.cycle === undefined || (Number.isSafeInteger(record.cycle) && record.cycle >= 0)) &&
  (record.claimedAt === undefined || (Number.isFinite(record.claimedAt) && record.claimedAt >= 0)) &&
  Object.values(record.conditions).every(entry => object(entry) &&
    Number.isSafeInteger(entry.count) && entry.count >= 0 && typeof entry.done === "boolean" &&
    (entry.intent === undefined || intent(entry.intent))) &&
  Object.values(record.rewards).every(entry => (intent(entry) || (object(entry) && entry.state === "claimed")) &&
    (entry.pick === undefined || (Number.isSafeInteger(entry.pick) && entry.pick >= 0)) &&
    (entry.choice === undefined || (Number.isSafeInteger(entry.choice) && entry.choice >= 0)));

export const key = (...parts) => prefix + parts.join(":");

/** @param {(value: any) => boolean} [validate] */
export function read(owner, name, fallback, validate = () => true, versions = [1]) {
  const raw = owner.getDynamicProperty(name);
  if (raw === undefined) return fallback;
  try {
    if (typeof raw !== "string" || bytes(raw) > 8192) throw Error("invalid size or type");
    const result = JSON.parse(raw);
    if (!object(result) || !versions.includes(result.version) || !validate(result)) throw Error("invalid version or payload");
    return result;
  } catch (error) {
    throw Error(`Invalid dynamic property ${name}: ${error.message}`);
  }
}

export function write(owner, name, value) {
  const raw = JSON.stringify(value);
  if (bytes(raw) > 8192) throw Error(`Dynamic property exceeds 8 KiB: ${name}`);
  owner.setDynamicProperty(name, raw);
}

export function verifyMode(campaign, initialize = false) {
  const name = key("campaign", campaign.id);
  const data = read(world, name, undefined, value => ["solo", "team"].includes(value.mode));
  if (data && data.mode !== campaign.progressMode) throw Error(`Progress mode migration required: ${name}`);
  if (!data && initialize) write(world, name, { version: 1, mode: campaign.progressMode });
}

export const membershipValid = value => typeof value.teamId === "string" &&
  /^team_[1-9][0-9]*$/.test(value.teamId) && Number.isSafeInteger(value.revision) && value.revision > 0;

export function scopeFor(player, campaign) {
  verifyMode(campaign);
  if (campaign.progressMode === "solo") return { owner: player, id: player.id, parts: ["solo", campaign.id] };
  const membership = read(player, key("membership", campaign.id), undefined,
    membershipValid);
  if (!membership) return undefined;
  if (!read(world, key("team_meta", campaign.id, membership.teamId), undefined,
    value => value.id === membership.teamId && typeof value.name === "string")) {
    throw Error(`Missing team metadata: ${campaign.id}/${membership.teamId}`);
  }
  return { owner: world, id: membership.teamId, revision: membership.revision,
    parts: ["team", campaign.id, membership.teamId] };
}

export function recordFor(scope, quest) {
  if (scope.bountyRecord) return scope.bountyRecord(quest.id);
  return /*@edit*/adaptRecord(quest, /*@end*/read(scope.owner, key(...scope.parts, quest.id), {
    version: 1, revision: 0, complete: false, conditions: {}, rewards: {}
  }, recordValid)/*@edit*/)/*@end*/;
}
// @edit-begin

const COUNTED = ["collect", "kill", "break_block", "place_block", "interact_entity"];

/** Rewards that were added in the game after somebody had taken all there were. Only the time of that tells it. */
function missedRewards(quest, record) {
  const change = quest.edited ?? quest.settled;
  if (!change || !record.complete || record.claimedAt === undefined) return [];
  return change.fresh.filter(id => !Object.hasOwn(record.rewards, id) && quest.rewards.some(reward => reward.id === id));
}

/** Writes that down, because a pack without editing does not know which rewards were added in the game. */
export function keepMissedRewards(scope, campaign) {
  for (const quest of campaign.quests) {
    if (!(quest.edited ?? quest.settled)?.fresh.length) continue;
    const stored = read(scope.owner, key(...scope.parts, quest.id), undefined, recordValid);
    if (stored && missedRewards(quest, stored).length) transact(scope, campaign, quest, (_record, save) => { save(); });
  }
}

/** Reads progress made before a quest was changed in the game. docs/spec/ingame-editor.md section 6 */
function adaptRecord(quest, record) {
  const change = quest.edited ?? quest.settled;
  if (!change) return record;
  if (record.complete) {
    // Finished stays finished, and somebody who has taken everything gets nothing more.
    for (const { id, count = 1 } of quest.conditions) {
      if (!Object.hasOwn(record.conditions, id) || !record.conditions[id].done) record.conditions[id] = { count, done: true };
    }
    for (const id of missedRewards(quest, record)) record.rewards[id] = { state: "claimed" };
    return record;
  }
  for (const { id, type, count = 1, consume } of quest.conditions) {
    const state = Object.hasOwn(record.conditions, id) ? record.conditions[id] : undefined;
    // Items that were handed over are not asked for again.
    if (!state || state.intent || !COUNTED.includes(type) || consume && state.done) continue;
    state.done = state.count >= count;
  }
  return record;
}
// @edit-end

const FORCED = "$chapters";
const noneForced = Object.freeze({});

/** Chapters an administrator locked or unlocked by hand: { chapterId: "locked" | "unlocked" }. docs/spec/admin-commands.md */
function forcedChapters(scope) {
  if (scope.bountyRecord || !scope.owner?.getDynamicProperty) return noneForced;
  return read(scope.owner, key(...scope.parts, FORCED), undefined, value => object(value.chapters) &&
    Object.values(value.chapters).every(state => state === "locked" || state === "unlocked"))?.chapters ?? noneForced;
}

export function forceChapter(scope, campaign, id, state) {
  const chapters = { ...forcedChapters(scope) };
  if (chapters[id] === state) return;
  if (state) chapters[id] = state;
  else delete chapters[id];
  verifyMode(campaign, true);
  const name = key(...scope.parts, FORCED);
  if (Object.keys(chapters).length) write(scope.owner, name, { version: 1, chapters });
  else scope.owner.setDynamicProperty(name, undefined);
  notifyProgressWrite(scope);
}

export const requiredQuest = quest => !quest?.optional;

export function chapterProgress(campaign, chapterId, complete/*@exclusive*/, closed = closedRoutes(campaign, complete)/*@end*/) {
  const quests = campaign.quests.filter(quest => quest.chapterId === chapterId && requiredQuest(quest)/*@exclusive*/ && !closed.quests.has(quest.id)/*@end*/);
  return { done: quests.filter(quest => complete(quest.id)).length, total: quests.length };
}

// @exclusive-begin
// Quests of one exclusiveGroup shut each other out. The first completed member closes the rest, then
// everything that can only be reached through a closed quest. Derived from the completion records, never
// saved. Mirrors src/schema/exclusive.ts closedRoutes.
const nothingClosed = { quests: new Set(), chapters: new Set() };

function closedRoutes(campaign, complete) {
  const groups = new Map();
  for (const quest of campaign.quests) {
    if (!quest.exclusiveGroup) continue;
    if (!groups.has(quest.exclusiveGroup)) groups.set(quest.exclusiveGroup, []);
    groups.get(quest.exclusiveGroup).push(quest);
  }
  const closed = { quests: new Set(), chapters: new Set() };
  const queue = [];
  const close = quest => {
    if (closed.quests.has(quest.id) || complete(quest.id)) return;
    closed.quests.add(quest.id);
    queue.push(quest.id);
  };
  for (const members of groups.values()) {
    if (members.some(quest => complete(quest.id))) members.forEach(close);
  }
  if (!queue.length) return nothingClosed;
  const usable = prerequisiteCheck(campaign, complete); // @addons
  const reachable = id => {
    if (usable(id)) return true; // @addons
    return !closed.quests.has(id);
  };
  for (const id of queue) {
    for (const quest of campaign.quests) {
      if (quest.deps.includes(id) && !meets(quest.deps, quest.depMode, quest.depCount, reachable)) close(quest);
    }
    for (const chapter of campaign.chapters ?? []) {
      const rule = chapter.requires;
      if (!rule?.quests?.includes(id) || closed.chapters.has(chapter.id) || meets(rule.quests, rule.mode, undefined, reachable)) continue;
      closed.chapters.add(chapter.id);
      campaign.quests.filter(quest => quest.chapterId === chapter.id).forEach(close);
    }
  }
  return closed;
}
// @exclusive-end
function meets(ids, mode, count, complete) {
  const unique = [...new Set(ids)];
  const target = mode === "count" ? count : mode === "any" ? Math.min(unique.length, 1) : unique.length;
  return unique.filter(complete).length >= target;
}

const soloRevisions = new Map();
const teamRevisions = new Map();

function revisionTable(scope) {
  return scope.parts[0] === "solo" ? soloRevisions.get(scope.id) : teamRevisions;
}

export function progressRevision(scope) {
  return scope?.parts ? revisionTable(scope)?.get(scope.parts.join(":")) ?? 0 : 0;
}

export function forgetProgressRevision(playerId) {
  soloRevisions.delete(playerId);
}

function notifyProgressWrite(scope) {
  let table = revisionTable(scope);
  if (!table) soloRevisions.set(scope.id, table = new Map());
  table.set(scope.parts.join(":"), progressRevision(scope) + 1);
}

// @edit-begin
/** Makes everything that remembers this progress read it again. */
export const touchProgress = scope => notifyProgressWrite(scope);

// @edit-end
// @addons-begin
function unavailable(campaign, chapterId) {
  return Boolean(chapterId && campaign?.missingAddons?.(chapterId)?.length);
}

// Apply the policy only when a quest is used as a prerequisite. Never report
// synthetic completions in the record, totals, rewards or notifications.
function prerequisiteCheck(campaign, complete) {
  if (!campaign.missingAddons) return complete;
  return id => unavailable(campaign, campaign.questsById.get(id)?.chapterId)
    ? campaign.missingChapterPolicy !== "blocked" : complete(id);
}
// @addons-end
function chapterAccess(campaign, complete, progress, forced = noneForced/*@exclusive*/, closed = closedRoutes(campaign, complete)/*@end*/) {
  complete = prerequisiteCheck(campaign, complete); // @addons
  const results = new Map();
  let previous;
  for (const chapter of campaign.chapters ?? []) {
    const requirement = chapter.requires;
    let allowed = true;
    if (requirement && "quests" in requirement) {
      allowed = meets(requirement.quests, requirement.mode, undefined, complete);
    } else if (requirement) {
      allowed = false;
      if (previous && results.get(previous.id)) {
        const { done, total } = progress(previous.id);
        allowed = done === total;
      }
      if (!previous && results.size) allowed = true; // @exclusive
    }
    if (forced[chapter.id] === "unlocked") allowed = true;
    // @addons-begin
    if (requirement?.previousChapter && unavailable(campaign, previous?.id)) {
      allowed = campaign.missingChapterPolicy !== "blocked" || forced[chapter.id] === "unlocked";
    }
    if (unavailable(campaign, chapter.id)) allowed = false;
    // @addons-end
    results.set(chapter.id, allowed);
    if (closed.chapters.has(chapter.id)) continue; // @exclusive
    previous = chapter;
  }
  return results;
}

export function chapterUnlocked(campaign, chapter, complete) {
  return !!chapter && (chapterAccess(campaign, complete, id => chapterProgress(campaign, id, complete)).get(chapter.id) ?? false);
}

export const hasEverCompleted = record => record?.complete === true || (record?.cycle ?? 0) > 0;

export const allRewardsClaimed = (quest, record) =>
  (quest?.rewards ?? []).every(reward => Object.hasOwn(record.rewards, reward.id) && record.rewards[reward.id]?.state === "claimed");

export const hasPendingIntent = record =>
  Object.values(record?.conditions ?? {}).some(entry => Boolean(entry?.intent)) ||
  Object.values(record?.rewards ?? {}).some(entry => entry?.state === "pending");

export function cooldownRemainingMs(quest, record, now = Date.now()) {
  if (!quest?.repeatable || !record?.complete || !allRewardsClaimed(quest, record) || hasPendingIntent(record)) return 0;
  if (!Number.isFinite(record.claimedAt)) return 0;
  return Math.max(0, record.claimedAt + quest.repeatable.cooldownSec * 1000 - now);
}

export function createProgressSnapshot(scope, campaign, readRecord = recordFor) {
  const records = new Map();
  const totals = new Map();
  const rolled = new Set();
  let access;
  let forced;
  let routes; // @exclusive
  let revision = progressRevision(scope);
  const clearDerived = () => { totals.clear(); access = undefined; forced = undefined;/*@exclusive*/ routes = undefined;/*@end*/ };
  const sync = () => {
    const current = progressRevision(scope);
    if (revision === current) return;
    records.clear();
    clearDerived();
    revision = current;
  };
  const record = id => {
    sync();
    const quest = campaign.questsById?.get(id);
    if (!quest) return undefined;
    if (!records.has(id)) records.set(id, readRecord(scope, quest));
    return records.get(id);
  };
  const complete = id => hasEverCompleted(record(id));
  const prerequisite = prerequisiteCheck(campaign, complete); // @addons
// @exclusive-begin
  const closed = () => {
    sync();
    return routes ??= closedRoutes(campaign, complete);
  };
// @exclusive-end
  const progress = id => {
    sync();
    if (!totals.has(id)) totals.set(id, chapterProgress(campaign, id, complete/*@exclusive*/, closed()/*@end*/));
    return totals.get(id);
  };
  const forcedChapter = id => {
    sync();
    return (forced ??= forcedChapters(scope))[id];
  };
  // What an administrator decided for this quest: "locked", "unlocked" or nothing.
  const forcedQuest = id => record(id)?.admin
    ?? (forcedChapter(campaign.questsById?.get(id)?.chapterId) === "locked" ? "locked" : undefined);
  const chapter = id => {
    sync();
    if (forcedChapter(id) === "locked") return false;
    access ??= chapterAccess(campaign, complete, progress, forced/*@exclusive*/, closed()/*@end*/);
    return access.get(id) ?? false;
  };
  const isUnlocked = id => {
    sync();
    const quest = campaign.questsById?.get(id);
    if (!quest) return false;
    if (unavailable(campaign, quest.chapterId)) return false; // @addons
    const decided = forcedQuest(id);
    if (decided) return decided === "unlocked";
    if (closed().quests.has(id)) return false; // @exclusive
    const owner = campaign.chapters?.find(entry => entry.id === quest.chapterId);
    if (owner?.requires && !chapter(owner.id)) return false;
    if (campaign.missingAddons) return meets(quest.deps, quest.depMode, quest.depCount, prerequisite); // @addons
    return meets(quest.deps, quest.depMode, quest.depCount, complete);
  };
  return {
    campaign,
    rolled,
    record,
    complete,
    progress,
    chapter,
    prerequisite, // @addons
    closed: id => closed().quests.has(id) && record(id)?.admin !== "unlocked", // @exclusive
    forced: forcedQuest,
    forcedChapter,
    unlocked: isUnlocked,
    saved(id, value) {
      if (progressRevision(scope) !== revision + 1) records.clear();
      revision = progressRevision(scope);
      records.set(id, JSON.parse(JSON.stringify(value)));
      clearDerived();
    },
  };
}

// @reveal-begin
function revealed(node, snapshot) {
  const ids = node.reveal?.quests;
  if (!ids?.length || !node.visibility || node.visibility === "visible") return false;
  const mode = node.reveal?.mode ?? node.depMode ?? "all";
  const count = typeof mode === "number" ? mode : node.depCount ?? 1;
  return meets(ids, typeof mode === "number" ? "count" : mode, Math.min(count, new Set(ids).size), snapshot.complete);
}

// Mirrors src/editor/visibility.ts questVisibility. Reveal never changes unlocked().
// @reveal-end
export function questVisibility(quest, snapshot, page) {
  if (!quest) return "hidden";
  if (unavailable(snapshot.campaign, quest.chapterId)) return "hidden"; // @addons
  if (snapshot.complete(quest.id)) return "visible";
  const own = quest.visibility ?? "visible";
  const open = snapshot.unlocked(quest.id);
// @reveal-begin
  if (own !== "visible" && quest.reveal && (open || revealed(quest, snapshot))) return "visible";
// @reveal-end
  const mode = page?.visibilityMode ?? "all";
  if (mode !== "lookahead") {
    return own === "visible" || open ? "visible" : own;
  }
  if (own === "hidden" && !open) return "hidden";
  if (!quest.deps?.length) return own === "secret" && !open ? "secret" : "visible";
  const byId = snapshot.campaign?.questsById;
  const prerequisite = snapshot.prerequisite ?? snapshot.complete; // @addons
  const blocked = node => (node.visibility ?? "visible") === "hidden" && !snapshot.complete(node.id) && !snapshot.unlocked(node.id)/*@reveal*/ && !revealed(node, snapshot)/*@end*/;
  let reached = false;
  for (const parentId of quest.deps) {
    // @addons-begin
    if (unavailable(snapshot.campaign, byId?.get(parentId)?.chapterId)) {
      if (prerequisite(parentId)) { reached = true; break; }
      continue;
    }
    // @addons-end
    if (snapshot.complete(parentId)) { reached = true; break; }
    const parent = byId?.get(parentId);
    if (!parent || blocked(parent)) continue;
    for (const grandId of parent.deps ?? []) {
      // @addons-begin
      if (unavailable(snapshot.campaign, byId?.get(grandId)?.chapterId)) {
        if (prerequisite(grandId)) { reached = true; break; }
        continue;
      }
      // @addons-end
      if (snapshot.complete(grandId)) { reached = true; break; }
    }
    if (reached) break;
  }
  if (!reached) return "hidden";
  return own === "secret" && !open ? "secret" : "visible";
}

export function chapterForScope(scope, campaign, chapter, snapshot = createProgressSnapshot(scope, campaign)) {
  if (unavailable(campaign, chapter?.id)) return false; // @addons
  return !!chapter && ((!chapter.requires && !snapshot.forcedChapter?.(chapter.id)) || snapshot.chapter(chapter.id));
}

export function unlocked(scope, campaign, quest, snapshot = createProgressSnapshot(scope, campaign)) {
  if (unavailable(campaign, quest.chapterId)) return false; // @addons
  const decided = snapshot.forced?.(quest.id);
  if (decided) return decided === "unlocked";
  if (snapshot.closed?.(quest.id)) return false; // @exclusive
  const chapter = campaign.chapters?.find(entry => entry.id === quest.chapterId);
  if (chapter?.requires && !chapterForScope(scope, campaign, chapter, snapshot)) return false;
  if (campaign.missingAddons) return meets(quest.deps, quest.depMode, quest.depCount, prerequisiteCheck(campaign, snapshot.complete)); // @addons
  return meets(quest.deps, quest.depMode, quest.depCount, snapshot.complete);
}

/** Shut by a choice between quests. Always false in books without such choices. */
export const closedByRoute = (snapshot, id) => Boolean(snapshot.closed?.(id));

export function stateFor(scope, campaign, quest, record, snapshot = createProgressSnapshot(scope, campaign)) {
  if (unavailable(campaign, quest.chapterId)) return "locked"; // @addons
  record ??= snapshot.record(quest.id);
  if (record.complete) {
    return quest.rewards.some(reward => !Object.hasOwn(record.rewards, reward.id)) ? "claimable" : "complete";
  }
  return unlocked(scope, campaign, quest, snapshot) ? "active" : "locked";
}

// All inventory, XP and DP updates inside an operation run synchronously on the game thread.
export function transact(scope, campaign, quest, operation, snapshot = createProgressSnapshot(scope, campaign)) {
  if (unavailable(campaign, quest.chapterId)) return; // @addons
  const name = key(...scope.parts, quest.id);
  const lock = JSON.stringify([scope.id, name]);
  if (busy.has(lock)) return;
  busy.add(lock);
  try {
    const record = JSON.parse(JSON.stringify(snapshot.record(quest.id) ?? recordFor(scope, quest)));
    const save = () => {
      record.revision++;
      if (scope.saveBountyRecord) scope.saveBountyRecord(quest.id, record);
      else {
        verifyMode(campaign, true);
        write(scope.owner, name, record);
      }
      notifyProgressWrite(scope);
      snapshot.saved(quest.id, record);
    };
    return operation(record, save);
  } finally {
    busy.delete(lock);
  }
}

export function rollRepeatable(scope, campaign, quest, snapshot = createProgressSnapshot(scope, campaign), now = Date.now()) {
  if (unavailable(campaign, quest?.chapterId)) return false; // @addons
  if (!quest?.repeatable) return false;
  if (snapshot.rolled?.has(quest.id)) return false;
  snapshot.rolled?.add(quest.id);
  const current = snapshot.record(quest.id);
  if (!current?.complete || !allRewardsClaimed(quest, current) || hasPendingIntent(current)) return false;
  if (current.claimedAt === undefined) {
    transact(scope, campaign, quest, (record, save) => {
      if (!record.complete || !allRewardsClaimed(quest, record) || hasPendingIntent(record) || record.claimedAt !== undefined) return;
      record.claimedAt = now;
      save();
    }, snapshot);
    return false;
  }
  if (now < current.claimedAt + quest.repeatable.cooldownSec * 1000) return false;
  return Boolean(transact(scope, campaign, quest, (record, save) => {
    if (!record.complete || !allRewardsClaimed(quest, record) || hasPendingIntent(record)) return false;
    if (record.claimedAt === undefined || now < record.claimedAt + quest.repeatable.cooldownSec * 1000) return false;
    record.complete = false;
    record.conditions = {};
    record.rewards = {};
    delete record.claimedAt;
    delete record.readyToast;
    record.cycle = (record.cycle ?? 0) + 1;
    save();
    return true;
  }, snapshot));
}

export function rollAllRepeatables(scope, campaign, quests, snapshot, now = Date.now()) {
  let changed = false;
  for (const quest of quests ?? []) {
    if (quest.repeatable && rollRepeatable(scope, campaign, quest, snapshot, now)) changed = true;
  }
  return changed;
}

export function conditionState(record, id) {
  return Object.hasOwn(record.conditions, id) ? record.conditions[id] : {count: 0, done: false};
}

export function markCondition(record, quest, condition, count) {
  const target = condition.count ?? 1;
  record.conditions[condition.id] = { count: Math.min(count, target), done: count >= target };
  const wasComplete = record.complete;
  record.complete ||= quest.conditions.every(entry => conditionState(record, entry.id).done);
  if (!wasComplete && record.complete && !(quest.rewards?.length)) {
    record.claimedAt = Date.now();
  }
}
