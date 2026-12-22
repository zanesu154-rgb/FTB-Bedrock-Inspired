import { world } from "@minecraft/server";
import { bountyDefinition, campaigns, indexCampaignEvents } from "../config/index.js";
import { createProgressSnapshot, scopeFor } from "../progress/store.js";
import { inventory } from "../conditions/index.js";
import { BTB_SLOT_ICON_LEN, notify } from "../ui/toast.js";
import { BOUNTY_PROPERTY, acceptOffer, boardBenefits, cooldown, discountedCost, fillOffers, newBoard, refreshBoard, rerollSlots, rescheduleRefresh } from "./board.js";

const definition = bountyDefinition;
export const BOUNTY_CAMPAIGN = "$bounty";
const offers = new Map(definition?.pools.flatMap(pool => pool.bounties.map(bounty => [bounty.id, bounty])) ?? []);
export const bountyEnabled = Boolean(definition);
const objective = () => definition.reputation?.objective ?? "tzgq_rep";
const now = () => world.getAbsoluteTime();

function getScore(player, name) {
  try { return world.scoreboard.getObjective(name)?.getScore(player) ?? 0; }
  catch { return 0; }
}

export function addScore(player, name, points) {
  if (!points) return;
  const scoreboard = world.scoreboard;
  const entry = scoreboard.getObjective(name) ?? scoreboard.addObjective(name, name);
  entry.setScore(player, Math.min(2147483647, Math.max(-2147483648, getScore(player, name) + points)));
}

const addReputation = (player, points) => addScore(player, objective(), points);

function completed(player, reference) {
  for (const campaign of campaigns.values()) {
    const questId = reference.questId;
    const chapterId = reference.chapterId;
    if (questId && !campaign.questsById.has(questId) || chapterId && !campaign.chapters.some(chapter => chapter.id === chapterId)) continue;
    // @addons-begin
    const owner = questId ? campaign.questsById.get(questId).chapterId : chapterId;
    if (campaign.missingAddons?.(owner).length) {
      if (campaign.missingChapterPolicy !== "blocked") return true;
      continue;
    }
    // @addons-end
    let scope;
    try { scope = scopeFor(player, campaign); }
    catch { continue; }
    if (!scope) continue;
    const snapshot = createProgressSnapshot(scope, campaign);
    if (questId && snapshot.complete(questId)) return true;
    if (chapterId) {
      const progress = snapshot.progress(chapterId);
      if (progress.total > 0 && progress.done >= progress.total) return true;
    }
  }
  return false;
}

export function bountyAvailable(player) {
  if (definition?.missingAddons && !definition.pools.some(pool => pool.bounties.some(b => !definition.missingAddons(b.id).length))) return false; // @addons
  return bountyEnabled && (!definition.unlock || completed(player, definition.unlock));
}

function validSlot(slot) {
  if (!slot) return false;
  if (slot.state === "empty") return Number.isFinite(slot.readyAt);
  if (typeof slot.bountyId !== "string" || !Number.isSafeInteger(slot.instance) || slot.instance < 1) return false;
  if (slot.state === "offered") return true;
  if (slot.state !== "active" && slot.state !== "ready" && slot.state !== "failed") return false;
  const { record } = slot;
  return Number.isFinite(slot.acceptedAt) && (slot.deadline === undefined || Number.isFinite(slot.deadline)) &&
    Number.isSafeInteger(record?.revision) && typeof record.complete === "boolean" &&
    record.conditions && typeof record.conditions === "object" && record.rewards && typeof record.rewards === "object";
}

// The serialized property is the version token. Only the tick-local board
// expires with time. Campaign scopes stay attached to the same parsed slots.
// Bedrock can supply distinct wrappers for the same player within one tick.
const snapshots = new Map();
world.afterEvents.playerLeave.subscribe(({ playerId }) => snapshots.delete(playerId));

function snapshot(player, tick) {
  const last = snapshots.get(player.id);
  if (last?.tick === tick) return last;
  let raw;
  try { raw = player.getDynamicProperty(BOUNTY_PROPERTY); }
  catch (error) {
    snapshots.delete(player.id);
    throw error; // Never overwrite a board we could not read.
  }
  if (last && last.raw === raw) {
    last.tick = tick;
    last.board = undefined;
    return last;
  }
  const current = { tick, raw, state: load(raw, tick), contexts: new Map() };
  snapshots.set(player.id, current);
  return current;
}

function load(raw, tick) {
  try {
    const saved = JSON.parse(raw ?? "null");
    if (saved?.v === 1 && Array.isArray(saved.slots) && saved.slots.length <= 8 && Number.isSafeInteger(saved.serial)
        && Number.isFinite(saved.nextRefresh) && saved.slots.every(validSlot)) {
      if (saved.timings !== undefined) {
        saved.timings = Object.fromEntries(["refresh", "failed", "abandon"]
          .map(key => [key, saved.timings?.[key]])
          .filter(([key, minutes]) => validBountyMinutes(key, minutes)));
      }
// @journal-begin
      if (!Number.isSafeInteger(saved.completed) || saved.completed < 0) delete saved.completed;
      if (!Number.isSafeInteger(saved.lock) || saved.lock < 1) delete saved.lock;
// @journal-end
      return saved;
    }
  } catch { /* Bad or missing player data starts with a fresh board. */ }
  return newBoard(tick);
}

function save(player, state, raw = JSON.stringify(state)) {
  // Never retain a mutated snapshot after a failed write.
  const next = { tick: now(), raw, state: JSON.parse(raw), contexts: new Map() };
  snapshots.delete(player.id);
  player.setDynamicProperty(BOUNTY_PROPERTY, raw);
  snapshots.set(player.id, next);
}

export function validBountyMinutes(key, minutes) {
  return (key === "refresh" || key === "failed" || key === "abandon") &&
    Number.isFinite(minutes) && minutes >= 0 && minutes <= 1440 && (key !== "refresh" || minutes > 0);
}

function effectiveTimings(state) {
  return {
    refresh: state.timings?.refresh ?? definition.refreshMinutes,
    failed: state.timings?.failed ?? definition.failedCooldownMinutes ?? 3,
    abandon: state.timings?.abandon ?? definition.abandonCooldownMinutes ?? 8,
  };
}

export function bountyTimerSettings(player, key, minutes) {
  if (!bountyEnabled || (key !== undefined && !validBountyMinutes(key, minutes))) return undefined;
  const { state, tick } = readBountyBoard(player);
  if (key !== undefined) {
    state.timings = { ...state.timings, [key]: minutes };
    if (key === "refresh") rescheduleRefresh(state, tick, minutes);
    save(player, state);
  }
  return effectiveTimings(state);
}

function noticeFailure(player, bounty) {
  addReputation(player, -(bounty.failReputation ?? 0));
  notifyBounty(player, bounty, "bounty_failed", bounty.toastId?.replace(/^b/, "f"));
}

function notifyBounty(player, bounty, heading, toastId) {
  const headingKey = `tzgq.ui.${heading}`;
  const icon = bounty.iconTexture?.length <= BTB_SLOT_ICON_LEN ? bounty.iconTexture : undefined;
  if (!notify(player, { titleKey: bounty.quest.titleKey, icon, headingKey, toastId })) {
    player.sendMessage({ rawtext: [{ translate: headingKey }, { text: "\n" }, { translate: bounty.quest.titleKey }] });
  }
}

export function readBountyBoard(player, tick = now()) {
  if (!bountyEnabled) return undefined;
  const current = snapshot(player, tick);
  if (current.board) return current.board;
  const { state } = current;
  let reputation = getScore(player, objective());
  let benefits = boardBenefits(definition, reputation);
  const eligible = new Map();
  // Pools and single bounties share this check; a bounty only ever has a questId.
  const qualifies = entry => {
    const requirement = entry.requires;
    if (!requirement) return true;
    if (requirement.reputation !== undefined && reputation < requirement.reputation) return false;
    if (!requirement.questId) return true;
    if (!eligible.has(requirement.questId)) eligible.set(requirement.questId, completed(player, requirement));
    return eligible.get(requirement.questId);
  };

  const failed = [];
  refreshBoard(state, definition, tick, benefits, offers, qualifies, bounty => failed.push(bounty));
  const raw = JSON.stringify(state);
  if (current.raw !== raw) save(player, state, raw);
  for (const bounty of failed) noticeFailure(player, bounty);
  if (failed.length) {
    const saved = snapshots.get(player.id).state;
    reputation = getScore(player, objective());
    benefits = boardBenefits(definition, reputation);
    // Penalties can lock offered slots. Do not draw a second set of offers.
    let changed = false;
    for (let index = benefits.slots; index < saved.slots.length; index++) {
      if (saved.slots[index].state !== "offered") continue;
// @journal-begin
      if (saved.slots[index].instance === saved.lock) delete saved.lock;
// @journal-end
      cooldown(saved, index, tick, 0);
      changed = true;
    }
    if (changed) save(player, saved);
  }
  const latest = snapshots.get(player.id);
  latest.board = { state: latest.state, tick, reputation, benefits, qualifies };
  return latest.board;
}

export function activeBountyCampaign(player, includeReady = false) {
  if (!bountyEnabled) return undefined;
  const tick = now(), saved = snapshot(player, tick).state;
  if (!saved.slots.some(slot => slot.state === "active" || includeReady && slot.state === "ready")) return undefined;
  const board = readBountyBoard(player, tick);
  const contexts = snapshots.get(player.id).contexts;
  const ready = includeReady && board.state.slots.some(slot => slot.state === "ready");
  if (contexts.has(ready)) return contexts.get(ready);
  const quests = board.state.slots.flatMap(slot => {
    if (slot.state !== "active" && !(includeReady && slot.state === "ready")) return [];
    if (!bountyOffer(slot)) return []; // @addons
    const entry = offers.get(slot.bountyId);
    return entry && slot.record ? [{
      ...entry.quest, id: `bounty:${slot.instance}`, bountyId: entry.id,
      detailId: entry.detailId,
    }] : [];
  });
  if (!quests.length) return undefined;
  const events = indexCampaignEvents(quests);
  const exploration = quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "reach_dimension" || condition.type === "reach_biome")
    .map(condition => ({ quest, condition })));
  const campaign = {
    id: BOUNTY_CAMPAIGN, titleKey: definition.titleKey, progressMode: "solo", quests,
    chapters: [{ id: "bounty", pages: [], completionToast: "off" }],
    questsById: new Map(quests.map(quest => [quest.id, quest])), successors: new Map(),
    ...events, pollConditions: [...events.pollConditions, ...exploration],
  };
  const instanceSlot = id => board.state.slots.find(slot => id === `bounty:${slot.instance}`);
  const scope = {
    owner: player, id: player.id, parts: ["solo", BOUNTY_CAMPAIGN],
    bountyRecord: id => instanceSlot(id)?.record,
    saveBountyRecord: (id, record) => {
      const slot = instanceSlot(id);
      if (!slot) throw Error("Bounty instance is gone");
      slot.record = record;
      const completedNow = slot.state === "active" && record.complete;
      if (completedNow) slot.state = "ready";
      save(player, board.state);
      if (completedNow) {
        const offer = offers.get(slot.bountyId);
        notifyBounty(player, offer, "bounty_complete", offer.toastId);
      }
    },
  };
  const context = { campaign, scope };
  contexts.set(ready, context);
  return context;
}

export function bountyDeath(player) {
  if (!bountyEnabled || player?.typeId !== "minecraft:player") return;
  const { state } = snapshot(player, now());
  const failed = [];
  for (const slot of state.slots) {
    const bounty = offers.get(slot.bountyId);
    if (!bountyOffer(slot)) continue; // @addons
    if (slot.state === "active" && bounty?.noDeath) {
      slot.state = "failed";
      failed.push(bounty);
    }
  }
  if (!failed.length) return;
  save(player, state);
  for (const bounty of failed) noticeFailure(player, bounty);
}

function pay(player, cost, amount, undo) {
  if (!amount) return true;
  if (cost.type === "scoreboard") {
    const score = getScore(player, cost.objective);
    if (score < amount) return false;
    if (undo) {
      const entry = world.scoreboard.getObjective(cost.objective);
      if (!entry) return false;
      undo.push(() => entry.setScore(player, score));
      entry.setScore(player, score - amount);
    }
    return true;
  }
  if (cost.type === "xp") {
    const current = cost.unit === "levels" ? player.level : player.getTotalXp?.();
    if (!Number.isFinite(current) || current < amount) return false;
    if (undo) {
      const total = player.getTotalXp?.();
      undo.push(() => {
        if (Number.isFinite(total) && player.addExperience) player.addExperience(total - player.getTotalXp());
        else player.addLevels(current - player.level);
      });
      if (cost.unit === "levels") player.addLevels(-amount);
      else player.addExperience(-amount);
    }
    return true;
  }
  const bag = inventory(player);
  if (!bag) return false;
  const matches = [];
  let available = 0;
  for (let i = 0; i < bag.size && available < amount; i++) {
    const stack = bag.getItem(i);
    if (stack?.typeId !== cost.itemId) continue;
    available += stack.amount;
    if (undo) matches.push([i, stack]);
  }
  if (available < amount) return false;
  if (!undo) return true;
  for (const [index, stack] of matches) {
    const original = stack.amount;
    undo.push(() => { stack.amount = original; bag.setItem(index, stack); });
    const take = Math.min(amount, original);
    if (take === stack.amount) bag.setItem(index);
    else { stack.amount -= take; bag.setItem(index, stack); }
    amount -= take;
    if (!amount) break;
  }
  return true;
}

export function bountyRerollStatus(player, { state, benefits, qualifies }, only) {
  const { cost } = definition.reroll;
  const amount = discountedCost(cost, benefits.discount);
  const affordable = pay(player, cost, amount, false);
  const canReroll = affordable && rerollSlots(state, definition, benefits.slots, qualifies, only).length > 0;
  return { amount, affordable, canReroll };
}

export function rerollBounties(player, only) {
  if (!bountyAvailable(player) || !definition.reroll) return false;
  const { state, tick, benefits, qualifies } = readBountyBoard(player);
  const slots = rerollSlots(state, definition, benefits.slots, qualifies, only);
  const { cost } = definition.reroll;
  if (!slots.length) return false;
  const next = { ...state, slots: state.slots.map(slot => ({ ...slot })) };
  // A full refresh starts a new passive period; filling one slot does not.
  if (only === undefined) rescheduleRefresh(next, tick, effectiveTimings(state).refresh);
  fillOffers(next, definition, slots, qualifies);
  const raw = JSON.stringify(next);
  // Bedrock string dynamic properties are limited to 32767 UTF-8 bytes.
  if (encodeURIComponent(raw).replace(/%[0-9A-F]{2}/g, "_").length > 32767) return false;
  const undo = [];
  try {
    if (!pay(player, cost, discountedCost(cost, benefits.discount), undo)) return false;
    save(player, next, raw);
    return true;
  } catch (error) {
    for (const restore of undo.reverse()) {
      try { restore(); }
      catch (failure) { console.warn(`[TZGQ] Bounty refund failed: ${failure}`); }
    }
    console.warn(`[TZGQ] Bounty reroll failed: ${error}`);
    return false;
  }
}

export function bountyOffer(slot) {
  if (slot?.bountyId && definition.missingAddons?.(slot.bountyId).length) return undefined; // @addons
  return offers.get(slot?.bountyId);
}

// @journal-begin
export function toggleBountyLock(player, index, instance) {
  if (!bountyAvailable(player)) return false;
  const { state, benefits } = readBountyBoard(player);
  const slot = state.slots[index];
  if (index >= benefits.slots || slot?.state !== "offered" || slot.instance !== instance || !bountyOffer(slot)) return false;
  if (state.lock === instance) delete state.lock;
  else state.lock = instance;
  save(player, state);
  return true;
}
// @journal-end
export function acceptBounty(player, index, instance) {
  if (!bountyAvailable(player)) return false;
  const { state, tick, benefits } = readBountyBoard(player);
  if (index >= benefits.slots || !acceptOffer(state, definition, index, instance, bountyOffer(state.slots[index]), tick)) return false;
  save(player, state);
  return true;
}

export function abandonBounty(player, index, instance) {
  const { state, tick } = readBountyBoard(player);
  const slot = state.slots[index];
  if (!slot || (slot.state !== "active" && slot.state !== "failed") || slot.instance !== instance) return false;
  if (!bountyOffer(slot)) return false; // @addons
  const penalty = slot.state === "active" ? bountyOffer(slot).abandonReputation ?? 0 : 0;
  const timings = effectiveTimings(state);
  cooldown(state, index, tick, slot.state === "failed" ? timings.failed : timings.abandon);
  save(player, state);
  addReputation(player, -penalty);
  return true;
}

export function finishBounty(player, index, instance) {
  const { state, tick } = readBountyBoard(player);
  const slot = state.slots[index], bounty = bountyOffer(slot);
  if (!bounty) return false; // @addons
  if (slot?.state !== "ready" || slot.instance !== instance || !bounty.quest.rewards.every(
    reward => ["claimed", "pending"].includes(slot.record.rewards[reward.id]?.state))) return false;
// @journal-begin
  state.completed = (state.completed ?? 0) + 1;
// @journal-end
  cooldown(state, index, tick, definition.cooldownMinutes);
  save(player, state);
  addReputation(player, bounty.reputation);
  return true;
}
