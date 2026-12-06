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
  Object.values(record.conditions).every(entry => object(entry) &&
    Number.isSafeInteger(entry.count) && entry.count >= 0 && typeof entry.done === "boolean" &&
    (entry.intent === undefined || intent(entry.intent))) &&
  Object.values(record.rewards).every(entry => intent(entry) || (object(entry) && entry.state === "claimed"));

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
  return read(scope.owner, key(...scope.parts, quest.id), {
    version: 1, revision: 0, complete: false, conditions: {}, rewards: {}
  }, recordValid);
}

export const requiredQuest = () => true;

export function chapterProgress(campaign, chapterId, complete) {
  const quests = campaign.quests.filter(quest => quest.chapterId === chapterId && requiredQuest(quest));
  return { done: quests.filter(quest => complete(quest.id)).length, total: quests.length };
}

function meets(ids, mode, count, complete) {
  const unique = [...new Set(ids)];
  const target = mode === "count" ? count : mode === "any" ? Math.min(unique.length, 1) : unique.length;
  return unique.filter(complete).length >= target;
}

export function chapterUnlocked(campaign, chapter, complete, seen = new Set()) {
  if (!chapter) return false;
  if (!chapter.requires) return true;
  if ("quests" in chapter.requires) return meets(chapter.requires.quests, chapter.requires.mode, undefined, complete);
  if (seen.has(chapter.id)) return false;
  seen.add(chapter.id);
  const previous = campaign.chapters[campaign.chapters.indexOf(chapter) - 1];
  if (!chapterUnlocked(campaign, previous, complete, seen)) return false;
  const progress = chapterProgress(campaign, previous.id, complete);
  return progress.done === progress.total;
}

export function chapterForScope(scope, campaign, chapter) {
  return chapterUnlocked(campaign, chapter, id => {
    const quest = campaign.questsById.get(id);
    return quest ? recordFor(scope, quest).complete : false;
  });
}

export function unlocked(scope, campaign, quest) {
  const chapter = campaign.chapters?.find(entry => entry.id === quest.chapterId);
  if (chapter?.requires && !chapterForScope(scope, campaign, chapter)) return false;
  return meets(quest.deps, quest.depMode, quest.depCount, id => {
    const prerequisite = campaign.questsById.get(id);
    return prerequisite ? recordFor(scope, prerequisite).complete : false;
  });
}

export function stateFor(scope, campaign, quest, record = recordFor(scope, quest)) {
  if (record.complete) {
    return quest.rewards.some(reward => !Object.hasOwn(record.rewards, reward.id)) ? "claimable" : "complete";
  }
  return unlocked(scope, campaign, quest) ? "active" : "locked";
}

// All inventory, XP and DP updates inside an operation run synchronously on the game thread.
export function transact(scope, campaign, quest, operation) {
  const name = key(...scope.parts, quest.id);
  const lock = JSON.stringify([scope.id, name]);
  if (busy.has(lock)) return;
  busy.add(lock);
  try {
    const record = recordFor(scope, quest);
    const save = () => {
      verifyMode(campaign, true);
      record.revision++;
      write(scope.owner, name, record);
    };
    return operation(record, save);
  } finally {
    busy.delete(lock);
  }
}

export function conditionState(record, id) {
  return Object.hasOwn(record.conditions, id) ? record.conditions[id] : {count: 0, done: false};
}

export function markCondition(record, quest, condition, count) {
  const target = condition.count ?? 1;
  record.conditions[condition.id] = { count: Math.min(count, target), done: count >= target };
  record.complete ||= quest.conditions.every(entry => conditionState(record, entry.id).done);
}
