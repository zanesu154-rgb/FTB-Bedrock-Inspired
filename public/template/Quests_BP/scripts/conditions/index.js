import { world } from "@minecraft/server";
import { createProgressSnapshot, conditionState, markCondition, rollRepeatable,/*@exclusive*/ scopeFor,/*@end*/ transact, unlocked } from "../progress/store.js";
import { autoClaim } from "../rewards/index.js";
import { enqueueQuestToast, playQuestSound } from "../ui/toast.js";

export function eventPlace(dimension, location) {
  const dimensionId = dimension?.id;
  const x = location?.x;
  const y = location?.y;
  const z = location?.z;
  if (typeof dimensionId !== "string" || ![x, y, z].every(value => typeof value === "number" && Number.isFinite(value))) return undefined;
  return { dimensionId, x, y, z, dimension };
}

export function whenIsActive(when) {
  return Boolean(when && (when.dimension || when.biome?.length || when.height || when.area || when.time));
}

function timeOfDay(raw) {
  const ticks = Math.trunc(Number(raw));
  if (!Number.isFinite(ticks)) return undefined;
  return ((ticks % 24000) + 24000) % 24000;
}

export function matchesWhen(when, place, biomeState, readTime) {
  if (!whenIsActive(when)) return true;
  if (!place) return false;
  if (when.dimension && place.dimensionId !== when.dimension) return false;
  if (when.area) {
    const { dimensionId, min, max } = when.area;
    if (place.dimensionId !== dimensionId) return false;
    if (place.x < min[0] || place.x > max[0] || place.y < min[1] || place.y > max[1] || place.z < min[2] || place.z > max[2]) return false;
  }
  if (when.height) {
    if (when.height.min !== undefined && place.y < when.height.min) return false;
    if (when.height.max !== undefined && place.y > when.height.max) return false;
  }
  if (when.time) {
    const time = timeOfDay(readTime());
    if (time === undefined) return false;
    const day = time <= 12999;
    if ((when.time === "day") !== day) return false;
  }
  if (when.biome?.length) {
    if (!biomeState.done) {
      biomeState.done = true;
      try {
        biomeState.id = place.dimension?.getBiome?.({ x: place.x, y: place.y, z: place.z })?.id;
      } catch {
        biomeState.failed = true;
      }
    }
    if (biomeState.failed || !when.biome.includes(biomeState.id)) return false;
  }
  return true;
}

export function inventory(player) {
  const container = player.getComponent("minecraft:inventory")?.container;
  if (!container) throw Error("Player inventory is unavailable");
  return container;
}

export function countInventory(player) {
  const counts = new Map();
  // One stack per item type, so an item-tag condition can ask that type for its tags later.
  const samples = new Map();
  const container = inventory(player);
  for (let slot = 0; slot < container.size; slot++) {
    const item = container.getItem(slot);
    if (!item) continue;
    counts.set(item.typeId, (counts.get(item.typeId) ?? 0) + item.amount);
    if (!samples.has(item.typeId)) samples.set(item.typeId, item);
  }
  counts.samples = samples;
  return counts;
}

/** Ids a condition accepts: the exported any-of list, or just its primary id. */
export function conditionIds(condition) {
  if (Array.isArray(condition.ids) && condition.ids.length) return condition.ids;
  const primary = condition.itemId ?? condition.blockId ?? condition.entityId;
  return primary ? [primary] : [];
}

function stackHasTag(stack, tag) {
  try {
    return Boolean(stack?.hasTag?.(tag));
  } catch {
    return false;
  }
}

export function itemMatches(condition, stack) {
  if (!stack) return false;
  if (conditionIds(condition).includes(stack.typeId)) return true;
  return Boolean(condition.itemTag) && stackHasTag(stack, condition.itemTag);
}

// @same-begin
// Explicit targets win in author order. Map insertion order follows the first inventory slot.
function matchingTypes(counts, condition) {
  const ids = new Set(conditionIds(condition));
  if (condition.itemTag) {
    for (const [id, stack] of counts.samples) {
      if (stackHasTag(stack, condition.itemTag)) ids.add(id);
    }
  }
  return [...ids];
}
// @same-end
/** How many items in an inventory count map satisfy a collect condition (any-of members are summed). */
export function collectCount(counts, condition) {
// @same-begin
  if (condition.sameItem) {
    let best = 0;
    for (const id of matchingTypes(counts, condition)) best = Math.max(best, counts.get(id) ?? 0);
    return best;
  }
// @same-end
  const ids = conditionIds(condition);
  if (!condition.itemTag && ids.length === 1) return counts.get(ids[0]) ?? 0;
  let total = 0;
  for (const [typeId, amount] of counts) {
    if (ids.includes(typeId) || (condition.itemTag && stackHasTag(counts.samples?.get(typeId), condition.itemTag))) total += amount;
  }
  return total;
}

/** Event keys for a used item: its id, then "#<tag>" for each of its item tags. */
export function itemEventKeys(itemId, itemStack) {
  let tags = [];
  try {
    tags = itemStack?.getTags?.() ?? [];
  } catch {
    tags = [];
  }
  return [itemId, ...tags.map(tag => `#${tag}`)];
}

let activeBatch;

function lockedMode(campaign, quest, indexed) {
  return indexed ?? quest.lockedProgress
    ?? campaign.chapters?.find(entry => entry.id === quest.chapterId)?.lockedProgress
    ?? campaign.lockedProgress
    ?? "complete";
}

function progressGate(scope, campaign, quest, snapshot, indexed) {
  if (campaign.missingAddons?.(quest.chapterId)?.length) return "skip"; // @addons
  if (snapshot.closed?.(quest.id)) return "skip"; // @exclusive
  const record = snapshot.record(quest.id);
  if (snapshot.forced?.(quest.id) === "locked") return "skip";
  const open = unlocked(scope, campaign, quest, snapshot);
  if (scope.bountyRecord) return open ? "finish" : "skip";
  if ((record?.cycle ?? 0) > 0) return open ? "finish" : "skip";
  if (open) return "finish";
  const mode = lockedMode(campaign, quest, indexed);
  if (mode === "afterUnlock") return "skip";
  const chapter = campaign.chapters?.find(entry => entry.id === quest.chapterId);
  if (chapter?.requires && !snapshot.chapter?.(chapter.id)) return "count";
  return mode === "complete" ? "finish" : "count";
}

function applyProgress(record, quest, condition, count, gate) {
  markCondition(record, quest, condition, count);
  if (gate !== "finish" && record.complete) {
    record.complete = false;
    delete record.claimedAt;
    record.awaitingUnlock = true;
  } else if (record.complete) delete record.awaitingUnlock;
}

function chaptersOpenedBy(campaign, quest, snapshot) {
  const chapters = campaign.chapters ?? [];
  const opened = [];
  for (let index = 0; index < chapters.length; index++) {
    const chapter = chapters[index];
    const requirement = chapter.requires;
    if (!requirement) continue;
    if ("quests" in requirement) {
      if (requirement.quests.includes(quest.id)) opened.push(chapter.id);
    } else if (index > 0 && /*@exclusive*/(true || /*@end*/quest.chapterId === chapters[index - 1].id/*@exclusive*/)/*@end*/ && snapshot.chapter(chapter.id)) opened.push(chapter.id);
  }
  return opened;
}

function releaseHeld(scope, campaign, snapshot, batch) {
  const seen = new Set(batch.map(quest => quest.id));
  const queue = [...batch];
  for (let index = 0; index < queue.length && index < 64; index++) {
    const opened = new Set(chaptersOpenedBy(campaign, queue[index], snapshot));
    const next = [
      ...(campaign.successors?.get(queue[index].id) ?? []),
      ...(campaign.quests ?? []).filter(quest => opened.has(quest.chapterId)),
    ];
    for (const quest of next) {
      if (campaign.missingAddons?.(quest.chapterId)?.length) continue; // @addons
      if (seen.has(quest.id)) continue;
      seen.add(quest.id);
      const record = snapshot.record(quest.id);
      if (!record || record.complete) continue;
      const ready = quest.conditions?.length && quest.conditions.every(entry => conditionState(record, entry.id).done);
      if (!ready || progressGate(scope, campaign, quest, snapshot) !== "finish") continue;
      const completed = transact(scope, campaign, quest, (current, save) => {
        if (current.complete || !quest.conditions.every(entry => conditionState(current, entry.id).done)) return false;
        current.complete = true;
        delete current.awaitingUnlock;
        if (!quest.rewards?.length) current.claimedAt = Date.now();
        save();
        return true;
      }, snapshot);
      if (completed) {
        batch.push(quest);
        queue.push(quest);
      }
    }
  }
}

// @exclusive-begin
/** Tells everyone sharing this progress which route was taken, once another route has closed. */
function announceRoute(player, campaign, scope, quest, snapshot) {
  if (!quest.exclusiveGroup || !campaign.quests.some(other =>
    other.exclusiveGroup === quest.exclusiveGroup && snapshot.closed(other.id))) return;
  const team = campaign.progressMode === "team" ? world.getAllPlayers().filter(other => {
    try { return scopeFor(other, campaign)?.id === scope.id; } catch { return false; }
  }) : [player];
  const text = { translate: "tzgq.ui.route_chosen", with: { rawtext: [{ translate: quest.titleKey }] } };
  for (const member of team) member?.sendMessage?.(text);
}
// @exclusive-end
function announceBatch(player, campaign, scope, quests, snapshot) {
  if (!quests.length) return;
  for (const quest of quests) announceRoute(player, campaign, scope, quest, snapshot); // @exclusive
  const soundedChapters = new Set();
  let questSounded = false;
  quests.forEach((quest, index) => {
    if (!player) return;
    let chapterSound;
    if (!scope.bountyRecord && !quest.optional && !snapshot.record(quest.id)?.cycle) {
      const chapter = campaign.chapters?.find(entry => entry.id === quest.chapterId);
      const ref = chapter?.completionSound ?? campaign.sounds?.chapterComplete;
      if (ref?.id && ref.source !== "silent" && (ref.volume ?? 1) > 0 && chapter && !soundedChapters.has(chapter.id)) {
        const { done, total } = snapshot.progress(quest.chapterId);
        if (total > 0 && done === total) {
          chapterSound = ref;
          soundedChapters.add(chapter.id);
        }
      }
    }
    const own = quest.completionSound ?? campaign.sounds?.questComplete;
    const sound = chapterSound ?? (!questSounded ? own : undefined);
    if (sound && !chapterSound) questSounded = true;
    if (sound && !scope.bountyRecord && typeof playQuestSound === "function") playQuestSound(player, sound);
    if (index < 3 && !quests.silent?.has(quest.id) && typeof enqueueQuestToast === "function") {
      const quiet = index > 0 && !chapterSound && !own;
      const shown = chapterSound ? { ...quest, completionSound: chapterSound } : quiet ? { ...quest, completionSound: { source: "silent" } } : quest;
      enqueueQuestToast(player, campaign, shown, snapshot);
    }
    autoClaim(player, campaign, scope, quest, snapshot);
  });
  if (player && quests.length > 3) player.sendMessage?.({ translate: "tzgq.ui.more_completed", with: [String(quests.length - 3)] });
}

function runSettled(player, campaign, scope, snapshot, fn) {
  const batch = [];
  batch.silent = new Set();
  const previous = activeBatch;
  activeBatch = batch;
  try {
    fn();
    releaseHeld(scope, campaign, snapshot, batch);
  } finally {
    activeBatch = previous;
  }
  if (previous) {
    previous.push(...batch);
    for (const id of batch.silent) previous.silent.add(id);
  } else announceBatch(player, campaign, scope, batch, snapshot);
}

/** Opens what quests completed by an administrator lead to, then announces them together. */
export function settleAdmin(player, campaign, scope, snapshot, completed, quiet) {
  const batch = [];
  batch.silent = new Set();
  // The follow-up queue takes a limited number of quests at a time.
  for (let index = 0; index < completed.length; index += 20) {
    const part = completed.slice(index, index + 20);
    const known = part.length;
    releaseHeld(scope, campaign, snapshot, part);
    for (const quest of quiet ? part.slice(known) : part) if (!batch.includes(quest)) batch.push(quest);
  }
  announceBatch(player, campaign, scope, batch, snapshot);
}

// @edit-begin
/** Completes quests whose goals were already met when an administrator changed them, or what comes before them. */
export function settleEdited(player, campaign, scope, snapshot = createProgressSnapshot(scope, campaign)) {
  runSettled(player, campaign, scope, snapshot, () => {
    for (const quest of campaign.quests) {
      if (!quest.conditions.length || snapshot.record(quest.id).complete) continue;
      const completed = transact(scope, campaign, quest, (record, save) => {
        if (record.complete || !quest.conditions.every(entry => conditionState(record, entry.id).done)) return false;
        if (progressGate(scope, campaign, quest, snapshot) !== "finish") return false;
        record.complete = true;
        delete record.awaitingUnlock;
        if (!quest.rewards.length) record.claimedAt = Date.now();
        save();
        return true;
      }, snapshot);
      if (completed) afterCompletion(player, campaign, scope, quest, snapshot);
    }
  });
}
// @edit-end
// Called only after a successful incomplete -> complete transaction. A ready
// item-submission toast is informational and does not count as completion.
function afterCompletion(player, campaign, scope, quest, snapshot, notifiedReady = false) {
  if (activeBatch) {
    activeBatch.push(quest);
    if (notifiedReady) activeBatch.silent.add(quest.id);
    return;
  }
  // BEGIN sound policy
  // Completion sounds are exclusive. A repeat cycle has already contributed
  // to chapter progress, and optional quests never fill the last required slot.
  let chapterSound;
  if (!scope.bountyRecord && !quest.optional && !snapshot.record(quest.id)?.cycle) {
    const chapter = campaign.chapters?.find(entry => entry.id === quest.chapterId);
    const ref = chapter?.completionSound ?? campaign.sounds?.chapterComplete;
    if (ref?.id && ref.source !== "silent" && (ref.volume ?? 1) > 0) {
      const { done, total } = snapshot.progress(quest.chapterId);
      if (total > 0 && done === total) chapterSound = ref;
    }
  }
  const sound = chapterSound ?? quest.completionSound ?? campaign.sounds?.questComplete;
  if (sound && !scope.bountyRecord) playQuestSound(player, sound);
  if (!notifiedReady && typeof enqueueQuestToast === "function") {
    // A legacy project may have only a chapter override. Suppress the
    // notification adapter's own orb without mutating the stored quest.
    enqueueQuestToast(player, campaign, chapterSound ? { ...quest, completionSound: chapterSound } : quest, snapshot);
  }
  // END sound policy
  autoClaim(player, campaign, scope, quest, snapshot);
}

export function inspect(player, campaign, scope, dimensionsOnly = false, firstQuest, snapshot = createProgressSnapshot(scope, campaign)) {
  return runSettled(player, campaign, scope, snapshot, () => inspectNow(player, campaign, scope, dimensionsOnly, firstQuest, snapshot));
}

function inspectNow(player, campaign, scope, dimensionsOnly, firstQuest, snapshot) {
  const collectOnly = dimensionsOnly === "collect";
  const dimsOnly = dimensionsOnly === true || dimensionsOnly === "dimensions";
  if (collectOnly && campaign.hasCollect === false && !campaign.hasSubmit) return;
  let counts;
  let biome;
  let queriedBiome = false;
  const queue = firstQuest ? [firstQuest] : [...campaign.quests];
  for (let index = 0; index < queue.length; index++) {
    const quest = queue[index];
    if (campaign.missingAddons?.(quest.chapterId)?.length) continue; // @addons
    rollRepeatable(scope, campaign, quest, snapshot);
    let becameReady = false;
    const completed = transact(scope, campaign, quest, (record, save) => {
      const gate = progressGate(scope, campaign, quest, snapshot);
      if (record.complete || gate === "skip") return false;
      let changed = false;
      for (const condition of quest.conditions) {
        if (conditionState(record, condition.id).done) continue;
        let matches = false;
        if (!collectOnly && condition.type === "reach_dimension") matches = player.dimension.id === condition.dimensionId;
        if (!collectOnly && !dimsOnly && condition.type === "reach_biome" &&
          (!condition.dimensionId || player.dimension.id === condition.dimensionId)) {
          if (!queriedBiome) {
            queriedBiome = true;
            try {
              biome = player.dimension.getBiome(player.location)?.id;
            } catch {
              // Unloaded positions can be checked again on the next interaction.
            }
          }
          matches = biome === condition.biomeId;
        }
        if (!dimsOnly && condition.type === "collect" && !condition.consume) {
          counts ??= countInventory(player);
          matches = collectCount(counts, condition) >= condition.count;
        }
        if (matches) {
          applyProgress(record, quest, condition, condition.count ?? 1, gate);
          changed = true;
        }
      }
      if (!dimsOnly && !record.complete && quest.conditions.some(isSubmitCondition)) {
        const ready = readyToSubmit(record, quest, () => (counts ??= countInventory(player)));
        // A locked quest can already be holding the items. Wait until it unlocks
        // before marking or announcing that; a flag already stored keeps the old path.
        if (ready && !record.readyToast && unlocked(scope, campaign, quest, snapshot)) {
          record.readyToast = true;
          becameReady = true;
          changed = true;
        } else if (!ready && record.readyToast) {
          delete record.readyToast;
          changed = true;
        }
      }
      if (changed) save();
      return record.complete;
    }, snapshot);
    // Quests finished by submitting items notify once their items are ready, not after the submit.
    if (becameReady && typeof enqueueQuestToast === "function") enqueueQuestToast(player, campaign, quest, snapshot);
    if (completed) {
      afterCompletion(player, campaign, scope, quest, snapshot);
      queue.push(...(campaign.successors.get(quest.id) ?? []));
    }
  }
}

function isSubmitCondition(condition) {
  return condition.type === "collect" && condition.consume === true;
}

/** Every unfinished condition is a submit whose items the player already carries. */
export function readyToSubmit(record, quest, getCounts) {
  let submits = 0;
  for (const condition of quest.conditions) {
    const state = conditionState(record, condition.id);
    if (state.done) continue;
    if (!isSubmitCondition(condition) || state.intent) return false;
    if (collectCount(getCounts(), condition) < (condition.count ?? 1)) return false;
    submits++;
  }
  return submits > 0;
}

export function inspectCollect(player, campaign, scope, snapshot) {
  return inspect(player, campaign, scope, "collect", undefined, snapshot);
}

export function completeCondition(player, campaign, scope, quest, condition, snapshot = createProgressSnapshot(scope, campaign)) {
  if (campaign.missingAddons?.(quest.chapterId)?.length) return false; // @addons
  let changed = false;
  runSettled(player, campaign, scope, snapshot, () => {
    const completed = transact(scope, campaign, quest, (record, save) => {
      const current = conditionState(record, condition.id);
      const gate = progressGate(scope, campaign, quest, snapshot);
      if (record.complete || current.done || gate === "skip") return false;
      applyProgress(record, quest, condition, condition.count ?? 1, gate);
      changed = true;
      save();
      return gate === "finish" && record.complete;
    }, snapshot);
    if (completed && player) afterCompletion(player, campaign, scope, quest, snapshot);
  });
  return changed;
}

function entriesNeedPlace(entries) {
  return Boolean(entries?.some(entry => whenIsActive(entry.condition?.when)));
}

function resolvePlace(place, eligible) {
  if (typeof place !== "function") return place;
  if (!entriesNeedPlace(eligible)) return undefined;
  try {
    return place();
  } catch {
    return undefined;
  }
}

function eventCandidates(campaign, type, target) {
  // @addons-begin
  const entries = indexedCandidates(campaign, type, target);
  return campaign.missingAddons ? entries?.filter(({ quest }) => !campaign.missingAddons(quest.chapterId)?.length) : entries;
}

function indexedCandidates(campaign, type, target) {
  // @addons-end
  if (!Array.isArray(target)) {
    return campaign.events?.get(`${type}:${target}`) ?? (type === "kill" ? campaign.kills?.get(target) : undefined);
  }
  // Several keys (an item id and its tags) can point at the same condition; credit it once.
  const seen = new Set();
  const out = [];
  for (const key of target) {
    for (const entry of campaign.events?.get(`${type}:${key}`) ?? []) {
      if (seen.has(entry)) continue;
      seen.add(entry);
      out.push(entry);
    }
  }
  return out;
}

// @tools-begin
function matchesTool(player, type, when, interaction) {
  const on = when?.onBlock;
  if (type === "use_item") {
    if (!on) return !interaction?.blockId;
    return on.blockIds.includes(interaction?.blockId) && (!on.sneaking || player.isSneaking);
  }
  const held = when?.held;
  if (!held) return true;
  try {
    let stack = interaction?.hand;
    if (type === "kill" || type === "kill_family"/*@tame*/ || type === "tame"/*@end*/) {
      const equipment = player.getComponent("minecraft:equippable");
      if (!equipment) return false;
      stack = equipment.getEquipment("Mainhand");
    }
    if (!stack) return !!held.empty;
    return held.itemIds?.includes(stack.typeId) || (held.itemTag && stackHasTag(stack, held.itemTag));
  } catch {
    return false;
  }
}
// @tools-end
export function creditEvent(player, campaign, scope, type, target, snapshot, place/*@tools*/, interaction/*@end*/) {
// @breed-begin
  const offspring = type === "breed" ? target : undefined;
  if (offspring) target = [offspring.typeId, "*"];
// @breed-end
// @tame-begin
  const animal = type === "tame" ? target : undefined;
  if (animal) target = [animal.typeId, "*"];
// @tame-end
  const candidates = eventCandidates(campaign, type, target)/*@tools*/?.filter(({ condition }) => matchesTool(player, type, condition.when, interaction))/*@end*/;
  if (!candidates?.length) return 0;
  snapshot ??= createProgressSnapshot(scope, campaign);
  for (const { quest } of candidates) rollRepeatable(scope, campaign, quest, snapshot);
  const eligible = candidates.filter(({ quest, condition, mode }) => {
// @breed-begin
    if (offspring && condition.family) {
      try {
        if (!offspring.getComponent("minecraft:type_family")?.hasTypeFamily(condition.family)) return false;
      } catch { return false; }
    }
// @breed-end
// @tame-begin
    if (animal && condition.family) {
      try {
        if (!animal.getComponent("minecraft:type_family")?.hasTypeFamily(condition.family)) return false;
      } catch { return false; }
    }
// @tame-end
    const record = snapshot.record(quest.id);
    return !record.complete && !conditionState(record, condition.id).done && progressGate(scope, campaign, quest, snapshot, mode) !== "skip";
  });
  place = resolvePlace(place, eligible);
  const biomeState = { done: false };
  let cachedTime;
  let readTimeCount = 0;
  const readTime = () => {
    if (!readTimeCount) {
      readTimeCount = 1;
      try {
        cachedTime = world?.getTimeOfDay?.();
      } catch {
        cachedTime = undefined;
      }
    }
    return cachedTime;
  };
  let credited = 0;
  runSettled(player, campaign, scope, snapshot, () => {
    for (const { quest, condition, mode } of eligible) {
      if (whenIsActive(condition.when) && !matchesWhen(condition.when, place, biomeState, readTime)) continue;
      const completed = transact(scope, campaign, quest, (record, save) => {
        const current = conditionState(record, condition.id);
        const gate = progressGate(scope, campaign, quest, snapshot, mode);
        if (record.complete || current.done || gate === "skip") return false;
// @tame-begin
        if (animal && current.tamed?.includes(animal.id)) return false;
// @tame-end
        applyProgress(record, quest, condition, current.count + 1, gate);
// @tame-begin
        if (animal) record.conditions[condition.id].tamed = [...(current.tamed ?? []), animal.id].slice(-256);
// @tame-end
        credited++;
        save();
        return gate === "finish" && record.complete;
      }, snapshot);
      if (completed && player) afterCompletion(player, campaign, scope, quest, snapshot);
    }
  });
  return credited;
}

export function creditKill(campaign, scope, entityId, player, deadEntity) {
  const matchedFamilies = [];
  if (campaign.killFamilies?.size && deadEntity) {
    try {
      const familyComponent = deadEntity.getComponent?.("minecraft:type_family");
      if (familyComponent?.hasTypeFamily) {
        for (const family of campaign.killFamilies) {
          if (familyComponent.hasTypeFamily(family)) matchedFamilies.push(family);
        }
      }
    } catch {
      // Unreadable or removed entity skips family counting for this event.
    }
  }
  const direct = campaign.events?.get(`kill:${entityId}`) ?? campaign.kills?.get(entityId);
  if (!direct?.length && !matchedFamilies.length) return 0;
  // @addons-begin
  if (campaign.missingAddons) {
    // creditEvent filters chapters first. Avoid reading a dead entity's location
    // for conditions that exist only in unavailable chapters.
    const snapshot = createProgressSnapshot(scope, campaign);
    let place;
    const read = () => place ??= killPlace(player, deadEntity);
    let credited = direct?.length ? creditEvent(player, campaign, scope, "kill", entityId, snapshot, read) : 0;
    for (const family of matchedFamilies) {
      credited += creditEvent(player, campaign, scope, "kill_family", family, snapshot, read);
    }
    return credited;
  }
  // @addons-end
  const snapshot = createProgressSnapshot(scope, campaign);
  let needsPlace = entriesNeedPlace(direct);
  if (!needsPlace) {
    for (const family of matchedFamilies) {
      if (entriesNeedPlace(campaign.events?.get(`kill_family:${family}`))) {
        needsPlace = true;
        break;
      }
    }
  }
  // Only read a location when a candidate has when. A dead entity may already be
  // invalid, and newer @minecraft/server builds throw on location or dimension.
  // If that body cannot be read, judge when against the killer's position.
  // Conditions without when never depend on this read.
  const place = needsPlace ? killPlace(player, deadEntity) : undefined;
  let total = 0;
  if (direct?.length) total += creditEvent(player, campaign, scope, "kill", entityId, snapshot, place);
  for (const family of matchedFamilies) {
    total += creditEvent(player, campaign, scope, "kill_family", family, snapshot, place);
  }
  return total;
}

function killPlace(player, deadEntity) {
  try {
    if (deadEntity?.isValid) {
      const place = eventPlace(deadEntity.dimension, deadEntity.location);
      if (place) return place;
    }
  } catch {
    // Invalid entity: fall through to the killer.
  }
  try {
    return eventPlace(player?.dimension, player?.location);
  } catch {
    return undefined;
  }
}

export function submit(player, campaign, scope, quest, condition, snapshot = createProgressSnapshot(scope, campaign)) {
  if (campaign.missingAddons?.(quest.chapterId)?.length) return "unavailable"; // @addons
  let becameComplete = false;
  let notifiedReady = false;
  const result = transact(scope, campaign, quest, (record, save) => {
    const current = conditionState(record, condition.id);
    if (record.complete || current.done || !unlocked(scope, campaign, quest, snapshot)) return "unavailable";
    if (current.intent) return "pending";
    if (condition.type === "checkmark") {
      markCondition(record, quest, condition, 1);
      becameComplete = record.complete;
      save();
      return "success";
    }
    if (condition.type !== "collect" || !condition.consume) return "unavailable";
    notifiedReady = record.readyToast === true;
    const container = inventory(player);
    const changes = [];
    let remaining = condition.count;
// @same-begin
    let selected;
    if (condition.sameItem) {
      const counts = countInventory(player);
      selected = matchingTypes(counts, condition).find(id => counts.get(id) >= remaining);
      if (!selected) return "missing";
    }
// @same-end
    for (let slot = 0; slot < container.size && remaining > 0; slot++) {
      const before = container.getItem(slot);
// @same-begin
      if (selected && before?.typeId !== selected) continue;
// @same-end
      if (!itemMatches(condition, before)) continue;
      const taken = Math.min(before.amount, remaining);
      const after = taken < before.amount ? before.clone() : undefined;
      if (after) after.amount -= taken;
      changes.push({ slot, before, after });
      remaining -= taken;
    }
    if (remaining) return "missing";
    record.conditions[condition.id] = {
      ...current, intent: { state: "pending", player: player.id, at: Date.now() }
    };
    save();
    const attempted = [];
    try {
      for (const change of changes) {
        attempted.push(change);
        container.setItem(change.slot, change.after);
      }
    } catch (error) {
      let restored = true;
      for (const change of attempted.reverse()) {
        try {
          container.setItem(change.slot, change.before);
        } catch {
          restored = false;
        }
      }
      console.warn(`[TZGQ] Submit ${campaign.id}/${scope.id}/${quest.id}/${condition.id}: ${error}`);
      if (!restored) return "pending";
      record.conditions[condition.id] = current;
      save();
      return "failed";
    }
    markCondition(record, quest, condition, condition.count);
    becameComplete = record.complete;
    save();
    return "success";
  }, snapshot);
  if (result === "success" && becameComplete) {
    // The ready toast already announced this quest; submitting it is the player's own action.
    runSettled(player, campaign, scope, snapshot, () => afterCompletion(player, campaign, scope, quest, snapshot, notifiedReady));
  }
  return result;
}
