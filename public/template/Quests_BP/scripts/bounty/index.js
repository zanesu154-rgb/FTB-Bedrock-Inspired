import { world } from "@minecraft/server";
import { bountyDefinition, campaigns, indexCampaignEvents } from "../config/index.js";
import { createProgressSnapshot, scopeFor } from "../progress/store.js";
import { inventory } from "../conditions/index.js";
import { BTB_SLOT_ICON_LEN, notify } from "../ui/toast.js";
import { BOUNTY_PROPERTY, acceptOffer, boardBenefits, cooldown, discountedCost, fillOffers, newBoard, refreshBoard, rescheduleRefresh } from "./board.js";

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

function addReputation(player, points) {
  if (!points) return;
  const name = objective();
  const scoreboard = world.scoreboard;
  const entry = scoreboard.getObjective(name) ?? scoreboard.addObjective(name, name);
  entry.setScore(player, Math.min(2147483647, Math.max(-2147483648, getScore(player, name) + points)));
}

function completed(player, reference) {
  for (const campaign of campaigns.values()) {
    const questId = reference.questId;
    const chapterId = reference.chapterId;
    if (questId && !campaign.questsById.has(questId) || chapterId && !campaign.chapters.some(chapter => chapter.id === chapterId)) continue;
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

function load(player, tick) {
  try {
    const saved = JSON.parse(player.getDynamicProperty(BOUNTY_PROPERTY) ?? "null");
    if (saved?.v === 1 && Array.isArray(saved.slots) && saved.slots.length <= 8 && Number.isSafeInteger(saved.serial)
        && Number.isFinite(saved.nextRefresh) && saved.slots.every(validSlot)) {
      if (saved.timings !== undefined) {
        saved.timings = Object.fromEntries(["refresh", "failed", "abandon"]
          .map(key => [key, saved.timings?.[key]])
          .filter(([key, minutes]) => validBountyMinutes(key, minutes)));
      }
      return saved;
    }
  } catch { /* Bad or missing player data starts with a fresh board. */ }
  return newBoard(tick);
}

const save = (player, state) => player.setDynamicProperty(BOUNTY_PROPERTY, JSON.stringify(state));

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

export function readBountyBoard(player, tick = now(), state = load(player, tick)) {
  if (!bountyEnabled) return undefined;
  const reputation = getScore(player, objective());
  const benefits = boardBenefits(definition, reputation);
  const eligible = new Map();
  const qualifies = pool => {
    const requirement = pool.requires;
    if (!requirement) return true;
    if (requirement.reputation !== undefined && reputation < requirement.reputation) return false;
    if (!requirement.questId) return true;
    if (!eligible.has(requirement.questId)) eligible.set(requirement.questId, completed(player, requirement));
    return eligible.get(requirement.questId);
  };
  const before = JSON.stringify(state);
  const failed = [];
  refreshBoard(state, definition, tick, benefits, offers, qualifies, bounty => failed.push(bounty));
  if (before !== JSON.stringify(state)) save(player, state);
  for (const bounty of failed) noticeFailure(player, bounty);
  if (failed.length) return readBountyBoard(player, tick, state);
  return { state, tick, reputation, benefits, qualifies };
}

export function activeBountyCampaign(player, includeReady = false) {
  if (!bountyEnabled) return undefined;
  const tick = now(), saved = load(player, tick);
  if (!saved.slots.some(slot => slot.state === "active" || includeReady && slot.state === "ready")) return undefined;
  const board = readBountyBoard(player, tick, saved);
  const quests = board.state.slots.flatMap(slot => {
    if (slot.state !== "active" && !(includeReady && slot.state === "ready")) return [];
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
  return { campaign, scope };
}

export function bountyDeath(player) {
  if (!bountyEnabled || player?.typeId !== "minecraft:player") return;
  const tick = now(), state = load(player, tick);
  const failed = [];
  for (const slot of state.slots) {
    const bounty = offers.get(slot.bountyId);
    if (slot.state === "active" && bounty?.noDeath) {
      slot.state = "failed";
      failed.push(bounty);
    }
  }
  if (!failed.length) return;
  save(player, state);
  for (const bounty of failed) noticeFailure(player, bounty);
}

function pay(player, cost, amount, deduct) {
  if (!amount) return true;
  if (cost.type === "scoreboard") {
    const score = getScore(player, cost.objective);
    if (score < amount) return false;
    if (deduct) {
      const entry = world.scoreboard.getObjective(cost.objective);
      if (!entry) return false;
      entry.setScore(player, score - amount);
    }
    return true;
  }
  if (cost.type === "xp") {
    const current = cost.unit === "levels" ? player.level : player.getTotalXp?.();
    if (!Number.isFinite(current) || current < amount) return false;
    if (deduct) {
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
    if (deduct) matches.push([i, stack]);
  }
  if (available < amount) return false;
  if (!deduct) return true;
  for (const [index, stack] of matches) {
    const take = Math.min(amount, stack.amount);
    if (take === stack.amount) bag.setItem(index);
    else { stack.amount -= take; bag.setItem(index, stack); }
    amount -= take;
    if (!amount) break;
  }
  return true;
}

export function bountyRerollStatus(player, { state, benefits }) {
  const { cost } = definition.reroll;
  const amount = discountedCost(cost, benefits.discount);
  const affordable = pay(player, cost, amount, false);
  const canReroll = affordable && state.slots.some((slot, index) => slot.state === "offered" && index < benefits.slots);
  return { amount, affordable, canReroll };
}

export function rerollBounties(player) {
  if (!bountyAvailable(player) || !definition.reroll) return false;
  const { state, benefits, qualifies } = readBountyBoard(player);
  const slots = state.slots.flatMap((slot, index) => slot.state === "offered" && index < benefits.slots ? [index] : []);
  const { cost } = definition.reroll;
  if (!slots.length || !pay(player, cost, discountedCost(cost, benefits.discount), true)) return false;
  fillOffers(state, definition, slots, qualifies);
  save(player, state);
  return true;
}

export function bountyOffer(slot) {
  return offers.get(slot?.bountyId);
}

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
  if (slot?.state !== "ready" || slot.instance !== instance || !bounty.quest.rewards.every(
    reward => ["claimed", "pending"].includes(slot.record.rewards[reward.id]?.state))) return false;
  cooldown(state, index, tick, definition.cooldownMinutes);
  save(player, state);
  addReputation(player, bounty.reputation);
  return true;
}
