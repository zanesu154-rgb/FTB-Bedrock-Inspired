import { world } from "@minecraft/server";
import { campaigns, indexCampaignEvents } from "../config/index.js";
import { bookPrint, questPrints, questTexts } from "../generated/edit.js";
import { chapterUnlocked } from "../progress/store.js";

// Changes made to quests in the game, kept in the world. docs/spec/ingame-editor.md
const PREFIX = "tzgq:e1:";
/** The export whose changes an administrator decided about. */
const DECIDED = "tzgq:eb";
const MAX_BYTES = 8192;
export const MAX_ENTRIES = 12;
const MAX_TITLE = 240;
export const MAX_ABOUT = 960;
const MAX_COOLDOWN = 31536000;
/** The goals that can be made in the game, and the field that holds what they are about. */
export const goalFields = {
  collect: "itemId", kill: "entityId", break_block: "blockId", place_block: "blockId", interact_entity: "entityId", checkmark: undefined,
};
const SIMPLE = ["conditions", "rewards"];
const PLAIN = ["deps", "depMode", "depCount", "optional", "repeatable", "autoClaim"];

const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
/** The same for objects whose fields come in another order. */
const text = value => JSON.stringify(value, (_key, inner) => inner && typeof inner === "object" && !Array.isArray(inner)
  ? Object.fromEntries(Object.entries(inner).sort(([left], [right]) => left < right ? -1 : 1)) : inner);
const same = (left, right) => text(left) === text(right);
const whole = value => Number.isSafeInteger(value) && value >= 1;
export const byteLength = value => {
  let size = 0;
  for (const char of value) {
    const code = char.codePointAt(0);
    size += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return size;
};

const keyOf = (campaign, quest) => `${PREFIX}${campaign.id}:${quest.id}`;
/** quest object -> what the pack says, for every quest that was ever changed in this session. */
const originals = new WeakMap();
const patches = new WeakMap();
const versions = new WeakMap();
/** Rewards that came from the game, also when a newer pack has them: nobody who took everything gets them later. */
const added = new WeakMap();

/** The quest as the pack has it. */
export const originalOf = quest => originals.get(quest) ?? quest;
/** Goes up with every change, so an editor can see that somebody else was faster. */
export const editVersion = quest => versions.get(quest) ?? 0;
export const editOf = quest => patches.get(quest);
/** How many quests were changed on another export of the pack, until somebody decides about them. */
export function oldChanges() {
  if (world.getDynamicProperty(DECIDED) === bookPrint) return 0;
  return [...campaigns.values()].reduce((sum, campaign) => sum + campaign.quests.filter(quest => patches.has(quest) && patches.get(quest).build !== bookPrint).length, 0);
}
export const keepOldChanges = () => world.setDynamicProperty(DECIDED, bookPrint);

const settings = quest => ({
  deps: [...quest.deps], depMode: quest.depMode ?? "all", depCount: quest.depMode === "count" ? quest.depCount : undefined,
  optional: quest.optional === true, repeatable: quest.repeatable ? { cooldownSec: quest.repeatable.cooldownSec } : null, autoClaim: quest.autoClaim === true,
});

/** Everything an editor may change, as it is now. Title and about are missing while they are the exported ones. */
export function draftOf(quest) {
  return copy({ title: patches.get(quest)?.title, about: patches.get(quest)?.about,
    conditions: quest.conditions, rewards: quest.rewards, ...settings(quest) });
}

/** "all", "count" (it has details only the web editor knows) or "none". */
export function goalEditing(condition) {
  if (!Object.hasOwn(goalFields, condition.type)) return "none";
  const known = new Set(["id", "type", "count", goalFields[condition.type], ...(condition.type === "collect" ? ["consume"] : [])]);
  if (Object.keys(condition).every(field => known.has(field))) return "all";
  return condition.type === "checkmark" ? "none" : "count";
}
export const rewardEditing = reward => reward.type === "item" || reward.type === "xp" ? "all" : "none";

/* ---- from the stored form to a quest ---- */
function entry(list, saved) {
  if (saved.gone) return undefined;
  if (saved.type) return copy(saved);
  const own = list.find(other => other.id === saved.id);
  return own && { ...own, ...saved };
}

function applyTo(quest, patch) {
  const base = originals.get(quest);
  for (const field of SIMPLE) {
    const saved = patch?.[field]?.map(item => entry(base[field], item)).filter(Boolean);
    // What a newer pack added comes last.
    if (saved && patch.base) saved.push(...copy(base[field].filter(own => !patch[field].some(item => item.id === own.id))));
    // A new pack may have dropped every goal the change was built on.
    quest[field] = saved?.length || saved && patch[field].every(item => item.gone) ? saved : base[field];
  }
  for (const field of PLAIN) {
    const value = patch && Object.hasOwn(patch, field) ? patch[field] : base[field];
    if (value === undefined || value === null || value === false) delete quest[field];
    else quest[field] = copy(value);
  }
  if (quest.depMode !== "count") delete quest.depCount;
  // Texts written in the game are no keys, and the game shows a key it does not know as it is.
  // The book drops a text that begins with a digit.
  quest.titleKey = patch?.title?.replace(/^(?=\d)/, " ") ?? base.titleKey;
  quest.descriptionKey = patch?.about ?? base.descriptionKey;
  const known = added.get(quest);
  const fresh = [...new Set([...known ?? [], ...quest.rewards.map(reward => reward.id).filter(id => !base.rewards.some(own => own.id === id))])];
  // Progress made before a change is still read by its rules once a newer pack contains it.
  if (!patch && known) quest.settled = { fresh };
  else delete quest.settled;
  if (patch) quest.edited = { title: patch.title !== undefined, fresh, gone: base.deps.filter(id => !quest.deps.includes(id)) };
  else delete quest.edited;
}

/** What follows a choice between quests never finishes early. Mirrors exclusiveLockedProgress of the exporter. */
function guardRoutes(campaign) {
  if (!campaign.quests.some(quest => quest.exclusiveGroup)) return;
  const known = new Map();
  const follows = id => {
    if (known.has(id)) return known.get(id);
    known.set(id, false);
    const result = (campaign.questsById.get(id)?.deps ?? []).some(dep => campaign.questsById.get(dep)?.exclusiveGroup || follows(dep));
    known.set(id, result);
    return result;
  };
  for (const quest of campaign.quests) {
    if (quest.exclusiveGroup || !follows(quest.id)) continue;
    const mode = quest.lockedProgress ?? campaign.chapters.find(chapter => chapter.id === quest.chapterId)?.lockedProgress ?? campaign.lockedProgress ?? "complete";
    if (mode !== "complete") continue;
    if (!originals.has(quest)) originals.set(quest, copy(quest));
    quest.lockedProgress = "remember";
  }
}

/** The quest objects are shared by the whole book, so only the indexes have to be made again. */
function reindex(campaign) {
  for (const quest of campaign.quests) {
    const base = originals.get(quest);
    if (base?.lockedProgress) quest.lockedProgress = base.lockedProgress;
    else if (base) delete quest.lockedProgress;
  }
  if (campaign.quests.some(quest => quest.edited)) guardRoutes(campaign);
  campaign.successors.clear();
  for (const quest of campaign.quests) for (const dependency of quest.deps) {
    if (!campaign.successors.has(dependency)) campaign.successors.set(dependency, []);
    campaign.successors.get(dependency).push(quest);
  }
  Object.assign(campaign, indexCampaignEvents(campaign.quests, campaign));
}

function use(quest, patch) {
  if (!originals.has(quest)) originals.set(quest, copy(quest));
  if (patch) patches.set(quest, patch);
  else patches.delete(quest);
  if (patch?.added) added.set(quest, patch.added);
  applyTo(quest, patch);
}

const object = value => value && typeof value === "object" && !Array.isArray(value);
const listOf = value => value === undefined || Array.isArray(value) && value.every(item => object(item) && typeof item.id === "string");

function readPatch(raw) {
  const patch = JSON.parse(raw);
  if (!object(patch) || patch.v !== 1 || !listOf(patch.conditions) || !listOf(patch.rewards) ||
    patch.deps !== undefined && !Array.isArray(patch.deps) || patch.added !== undefined && !Array.isArray(patch.added)) throw Error("unknown content");
  return patch;
}

/** What the pack says in a language. Mirrors textLocale of src/store/gameEdits.ts. */
function packText(campaign, quest, locale, index) {
  const code = questTexts[locale] ? locale : Object.keys(questTexts).find(other => other.slice(0, 2) === locale?.slice(0, 2)) ?? "en_US";
  return questTexts[code]?.[campaign.id]?.[quest.id]?.[index];
}

/** Whether the pack already contains a change, because it was brought to the web editor and exported again. */
function inPack(campaign, quest, patch) {
  const base = originals.get(quest);
  const settled = value => { const all = settings(value); return { ...all, deps: all.deps.sort() }; };
  return ["title", "about"].every((field, index) => patch[field] === undefined || patch[field] === packText(campaign, quest, patch[field + "In"], index)) &&
    same(quest.conditions, base.conditions) && same(quest.rewards, base.rewards) && same(settled(quest), settled(base));
}

const CONTENT = ["title", "about", ...SIMPLE, ...PLAIN];
const hasContent = patch => CONTENT.some(field => Object.hasOwn(patch, field));

/** The pack counts again. A note about the rewards from the game stays. */
function settle(campaign, quest, known = []) {
  if (!originals.has(quest)) originals.set(quest, copy(quest));
  added.set(quest, known);
  const note = JSON.stringify({ v: 1, added: known });
  if (world.getDynamicProperty(keyOf(campaign, quest)) !== note) world.setDynamicProperty(keyOf(campaign, quest), note);
  use(quest, undefined);
}

/** Puts the changes of this world into the quests. Runs once, before any player joins. */
export function loadEdits() {
  let count = 0;
  for (const campaign of campaigns.values()) {
    let changed = false;
    for (const quest of campaign.quests) {
      const raw = world.getDynamicProperty(keyOf(campaign, quest));
      if (typeof raw !== "string") continue;
      try {
        const patch = readPatch(raw);
        // Quests can be gone in a newer pack.
        if (patch.deps) {
          patch.deps = patch.deps.filter(id => id !== quest.id && campaign.questsById.has(id));
          if (patch.depMode === "count") patch.depCount = Math.min(patch.depCount, patch.deps.length);
          if (patch.depCount === 0) Object.assign(patch, { depMode: "all", depCount: undefined });
        }
        if (hasContent(patch)) use(quest, patch);
        if (!hasContent(patch) || inPack(campaign, quest, patch)) {
          settle(campaign, quest, patch.added);
          continue;
        }
        changed = true;
        count++;
      } catch (error) {
        console.warn(`[TZGQ] Skipped the change of ${campaign.id}/${quest.id}: ${error}`);
      }
    }
    if (changed) reindex(campaign);
  }
  return count;
}

/* ---- from an editor's draft to the stored form ---- */
function freshId(taken) {
  let id;
  do id = "e" + Math.random().toString(36).slice(2, 8);
  while (taken.has(id));
  taken.add(id);
  return id;
}

/** Entries of the pack that were taken out, so that they differ from entries which a newer pack adds. */
const withGone = (stored, base) => [...stored, ...base.filter(own => !stored.some(item => item.id === own.id)).map(({ id }) => ({ id, gone: true }))];

const withoutCount = ({ count: _count, id: _id, ...rest }) => rest;

function storedGoals(quest, goals) {
  const base = originalOf(quest).conditions;
  const taken = new Set([...base, ...quest.conditions, ...goals].map(goal => goal.id));
  const used = new Set();
  const alike = (left, right) => left && same(withoutCount(left), withoutCount(right));
  return goals.map(goal => {
    let own = base.find(other => other.id === goal.id);
    // Changed to something else and back again: the first goal with its progress.
    if (!alike(own, goal)) own = base.find(other => alike(other, goal) && !goals.some(({ id }) => id === other.id)) ?? own;
    if (!used.has(own?.id) && alike(own, goal)) {
      used.add(own.id);
      return own.count === goal.count ? { id: own.id } : { id: own.id, count: goal.count };
    }
    // A goal about something else is a new goal: it starts from zero for everyone, online or not.
    const before = quest.conditions.find(other => other.id === goal.id);
    const kept = !own && !used.has(goal.id) && alike(before, goal);
    const id = kept ? goal.id : freshId(taken);
    used.add(id);
    const field = goalFields[goal.type];
    return { id, type: goal.type, ...(field ? { [field]: goal[field], count: goal.count } : {}), ...(goal.type === "collect" && goal.consume ? { consume: true } : {}) };
  });
}

function storedRewards(quest, rewards) {
  const base = originalOf(quest).rewards;
  const taken = new Set([...base, ...quest.rewards, ...rewards].map(reward => reward.id));
  const used = new Set();
  return rewards.map(reward => {
    const own = base.find(other => other.id === reward.id);
    // Keeps its ID when it changes, so nobody can take it twice.
    const id = reward.id && !used.has(reward.id) ? reward.id : freshId(taken);
    used.add(id);
    if (own && id === own.id) {
      if (same(own, reward)) return { id };
      const amount = reward.type === "item" ? "count" : "amount";
      if (own.type === reward.type && same({ ...own, [amount]: 0 }, { ...reward, [amount]: 0 })) return { id, [amount]: reward[amount] };
    }
    return reward.type === "item" ? { id, type: "item", itemId: reward.itemId, count: reward.count }
      : { id, type: "xp", unit: reward.unit, amount: reward.amount };
  });
}

/** Only what differs from the pack. Undefined when nothing does. */
function toPatch(campaign, quest, draft, locale) {
  const base = originalOf(quest);
  // The web editor sees by the print whether the quest was changed there as well.
  const patch = { v: 1, build: bookPrint, base: questPrints[campaign.id]?.[quest.id] ?? "" };
  const before = patches.get(quest), fixed = Object.keys(patch).length;
  for (const field of ["title", "about"]) {
    if (draft[field] === undefined) continue;
    patch[field] = field === "title" ? draft.title.trim() : draft.about;
    // The language somebody wrote it in, whoever saves the next change.
    const written = before?.[field] === patch[field] ? before[field + "In"] : locale;
    if (written) patch[field + "In"] = written;
  }
  const untouched = (stored, list) => stored.length === list.length && stored.every((item, index) => item.id === list[index].id && Object.keys(item).length === 1);
  const conditions = storedGoals(quest, draft.conditions);
  if (!untouched(conditions, base.conditions)) patch.conditions = withGone(conditions, base.conditions);
  const rewards = storedRewards(quest, draft.rewards);
  if (!untouched(rewards, base.rewards)) patch.rewards = withGone(rewards, base.rewards);
  const fresh = [...new Set([...added.get(quest) ?? [], ...rewards.map(reward => reward.id).filter(id => !base.rewards.some(own => own.id === id))])];
  const was = settings(base), now = settings({ ...draft, optional: !!draft.optional, autoClaim: !!draft.autoClaim });
  // The three belong together: how many of which quests.
  if (!same([was.deps, was.depMode, was.depCount], [now.deps, now.depMode, now.depCount])) {
    Object.assign(patch, { deps: now.deps, depMode: now.depMode, ...(now.depMode === "count" ? { depCount: now.depCount } : {}) });
  }
  for (const field of ["optional", "repeatable", "autoClaim"]) if (!same(was[field], now[field])) patch[field] = now[field];
  return Object.keys(patch).length > fixed ? { ...patch, ...(fresh.length ? { added: fresh } : {}) } : undefined;
}

/* ---- checks ---- */
/** Quests that can be completed at all, whichever way is chosen. */
function reachable(campaign, quests) {
  const view = { ...campaign, missingAddons: undefined, quests: quests.map(({ exclusiveGroup: _group, ...quest }) => quest) };
  view.questsById = new Map(view.quests.map(quest => [quest.id, quest]));
  const done = new Set();
  for (let changed = true; changed;) {
    changed = false;
    const open = new Set(view.chapters.filter(chapter => chapterUnlocked(view, chapter, id => done.has(id))).map(chapter => chapter.id));
    for (const quest of view.quests) {
      if (done.has(quest.id) || !open.has(quest.chapterId)) continue;
      const deps = [...new Set(quest.deps)];
      const needed = quest.depMode === "count" ? quest.depCount : quest.depMode === "any" ? Math.min(1, deps.length) : deps.length;
      if (deps.filter(id => done.has(id)).length < needed) continue;
      done.add(quest.id);
      changed = true;
    }
  }
  return done;
}

const rangeOk = value => {
  if (whole(value)) return true;
  const match = typeof value === "string" && /^([1-9][0-9]*)-([1-9][0-9]*)$/.exec(value);
  return !!match && whole(Number(match[1])) && whole(Number(match[2])) && Number(match[2]) >= Number(match[1]);
};

/**
 * What stops a draft from being saved: [{ code, index? }]. `known(kind, id)` says whether the world has
 * an item, block or entity.
 */
export function draftProblems(campaign, quest, draft, known) {
  const found = [];
  const add = (code, index) => found.push(index === undefined ? { code } : { code, index });
  if (draft.title !== undefined && !draft.title.trim()) add("title_empty");
  if (draft.title !== undefined && byteLength(draft.title.trim()) > MAX_TITLE) add("title_long");
  if (draft.about !== undefined && byteLength(draft.about) > MAX_ABOUT) add("about_long");
  const base = originalOf(quest);
  if (!draft.conditions.length && quest.conditions.length) add("goals_empty");
  if (draft.conditions.length > Math.max(MAX_ENTRIES, base.conditions.length, quest.conditions.length)) add("goals_many");
  if (draft.rewards.length > Math.max(MAX_ENTRIES, base.rewards.length, quest.rewards.length)) add("rewards_many");

  draft.conditions.forEach((goal, index) => {
    const before = [...quest.conditions, ...base.conditions].filter(other => other.id === goal.id);
    if (before.some(other => same(other, goal))) return;
    const mode = goalEditing(goal);
    const countOnly = before.some(other => same(withoutCount(other), withoutCount(goal)));
    if (mode === "none" || mode === "count" && !countOnly) return add("goal_kind", index);
    if (goal.type === "checkmark") return;
    if (!whole(goal.count)) add("goal_count", index);
    const field = goalFields[goal.type];
    if (!countOnly && (!goal[field] || !known({ itemId: "item", blockId: "block", entityId: "entity" }[field], goal[field]))) add("goal_target", index);
  });
  draft.rewards.forEach((reward, index) => {
    const before = [...quest.rewards, ...base.rewards].filter(other => other.id === reward.id);
    if (before.some(other => same(other, reward))) return;
    if (rewardEditing(reward) === "none") return add("reward_kind", index);
    if (reward.type === "xp") {
      if (!whole(reward.amount) || !["points", "levels"].includes(reward.unit)) add("reward_count", index);
      return;
    }
    if (!rangeOk(reward.count)) add("reward_count", index);
    if (!before.some(other => other.itemId === reward.itemId) && (!reward.itemId || !known("item", reward.itemId))) add("reward_target", index);
  });

  if (draft.repeatable && (!whole(draft.repeatable.cooldownSec) || draft.repeatable.cooldownSec > MAX_COOLDOWN)) add("cooldown");
  const deps = new Set(draft.deps);
  if (deps.size !== draft.deps.length || deps.has(quest.id) || draft.deps.some(id => !campaign.questsById.has(id))) add("deps_wrong");
  else if (!["all", "any", "count"].includes(draft.depMode)) add("deps_wrong");
  else if (draft.depMode === "count" && !(whole(draft.depCount) && draft.depCount <= deps.size)) add("deps_count");
  else if (!same([quest.deps, quest.depMode ?? "all", quest.depCount], [draft.deps, draft.depMode, draft.depCount]) || !!quest.optional !== !!draft.optional) {
    const after = reachable(campaign, campaign.quests.map(other => other === quest ? { ...other, ...copy(settings(draft)) } : other));
    for (const id of reachable(campaign, campaign.quests)) if (!after.has(id)) { add("deps_circle"); break; }
  }
  return found;
}

function store(campaign, quest, patch) {
  // Rewards of the pack that once came from the game are still remembered.
  const known = !patch && added.get(quest)?.filter(id => originalOf(quest).rewards.some(own => own.id === id));
  if (known?.length) settle(campaign, quest, known);
  else {
    if (!patch) added.delete(quest);
    world.setDynamicProperty(keyOf(campaign, quest), patch && JSON.stringify(patch));
    use(quest, patch);
  }
  versions.set(quest, editVersion(quest) + 1);
  reindex(campaign);
}

/** Saves a draft made at `version`. Returns the problems, or nothing when it is in the world. */
export function storeDraft(campaign, quest, draft, version, known, locale) {
  if (version !== editVersion(quest)) return [{ code: "stale" }];
  const problems = draftProblems(campaign, quest, draft, known);
  if (problems.length) return problems;
  const patch = toPatch(campaign, quest, draft, locale);
  if (patch && byteLength(JSON.stringify(patch)) > MAX_BYTES) return [{ code: "too_big" }];
  store(campaign, quest, patch);
  return [];
}

/** Back to what the pack says. */
export function dropEdit(campaign, quest) {
  if (patches.has(quest)) store(campaign, quest, undefined);
}

/** Removes every change of this world, for a new pack that contains what was worth keeping. Returns the changed campaigns. */
export function takeNewPack() {
  const known = new Set(), changed = [];
  for (const campaign of campaigns.values()) {
    const quests = campaign.quests.filter(quest => patches.has(quest));
    for (const quest of campaign.quests) known.add(keyOf(campaign, quest));
    if (!quests.length) continue;
    for (const quest of quests) {
      settle(campaign, quest, patches.get(quest).added);
      versions.set(quest, editVersion(quest) + 1);
    }
    reindex(campaign);
    changed.push(campaign);
  }
  for (const id of world.getDynamicPropertyIds()) if (id.startsWith(PREFIX) && !known.has(id)) world.setDynamicProperty(id, undefined);
  keepOldChanges();
  return changed;
}
