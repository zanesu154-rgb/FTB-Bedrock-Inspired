import { system, world } from "@minecraft/server";
import { bountyDefinitions, campaigns, indexCampaignEvents } from "../config/index.js";
import { createProgressSnapshot, scopeFor } from "../progress/store.js";
import { inventory } from "../conditions/index.js";
import { BTB_SLOT_ICON_LEN, notify } from "../ui/toast.js";
import { BOUNTY_PROPERTY, acceptOffer, boardBenefits, cooldown, discountedCost, fillOffers, newBoard, refreshBoard, rerollSlots, rescheduleRefresh } from "./board.js";

// Every board (docs/spec/multi-bounty.md) keeps its own slots, timers, objective and saved property.
// Functions take the board's definition last; it defaults to the first board.
const boards = bountyDefinitions;
export const BOUNTY_CAMPAIGN = "$bounty";
const offers = new Map(boards.map(def => [def, new Map(def.pools.flatMap(pool => pool.bounties.map(bounty => [bounty.id, bounty])))]));
export const bountyEnabled = boards.length > 0;
const objective = def => def.reputation?.objective ?? "tzgq_rep";
// The board of a project made before several boards existed has the ID "bounty" and keeps its old property.
const property = def => def.id === undefined || def.id === "bounty" ? BOUNTY_PROPERTY : `${BOUNTY_PROPERTY}:${def.id}`;
/** Instance numbers restart on every board, so quest IDs name the board as well. In memory only. */
export const bountyQuestId = (def, instance) => `bounty:${def.id ?? "bounty"}:${instance}`;
// The world's absolute time stops with the daylight cycle, and "/time set" can move it back. Timers keep
// going: this many ticks are added to it, and saved so they survive a restart (docs/spec/bounty.md).
const CLOCK_PROPERTY = "tzgq:bounty_clock";
const CLOCK_STEP = 20;
const CLOCK_SAVE = 200;
let clock;

function now() {
  const time = world.getAbsoluteTime(), tick = system.currentTick;
  if (!clock) {
    const saved = world.getDynamicProperty(CLOCK_PROPERTY);
    const ahead = Number.isFinite(saved) && saved > 0 ? saved : 0;
    clock = { time, tick, ahead, saved: ahead, savedAt: tick, last: 0 };
  }
  const ticks = tick - clock.tick;
  if (ticks >= CLOCK_STEP) {
    const missing = ticks - (time - clock.time);
    // The two counters can be read a tick apart; that is not a stopped clock.
    if (missing > 2) clock.ahead += missing;
    clock.time = time;
    clock.tick = tick;
    if (clock.ahead !== clock.saved && tick - clock.savedAt >= CLOCK_SAVE) {
      world.setDynamicProperty(CLOCK_PROPERTY, clock.ahead);
      clock.saved = clock.ahead;
      clock.savedAt = tick;
    }
  }
  return clock.last = Math.max(clock.last, time + clock.ahead);
}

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

const addReputation = (player, points, def) => addScore(player, objective(def), points);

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

export function bountyAvailable(player, def = boards[0]) {
  if (def?.missingAddons && !def.pools.some(pool => pool.bounties.some(b => !def.missingAddons(b.id).length))) return false; // @addons
  return Boolean(def) && (!def.unlock || completed(player, def.unlock));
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
const caches = new Map(boards.map(def => [def, new Map()]));
// Player ID -> accepted bounties of all boards as one campaign, valid while every board's snapshot is the same.
const contexts = new Map();
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  for (const snapshots of caches.values()) snapshots.delete(playerId);
  contexts.delete(playerId);
});

function snapshot(player, tick, def) {
  const snapshots = caches.get(def);
  const last = snapshots.get(player.id);
  if (last?.tick === tick) return last;
  let raw;
  try { raw = player.getDynamicProperty(property(def)); }
  catch (error) {
    snapshots.delete(player.id);
    throw error; // Never overwrite a board we could not read.
  }
  if (last && last.raw === raw) {
    last.tick = tick;
    last.board = undefined;
    return last;
  }
  const current = { tick, raw, state: load(raw, tick) };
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

function save(player, state, def, raw = JSON.stringify(state)) {
  const snapshots = caches.get(def);
  // Never retain a mutated snapshot after a failed write.
  const next = { tick: now(), raw, state: JSON.parse(raw) };
  snapshots.delete(player.id);
  player.setDynamicProperty(property(def), raw);
  snapshots.set(player.id, next);
}

export function validBountyMinutes(key, minutes) {
  return (key === "refresh" || key === "failed" || key === "abandon") &&
    Number.isFinite(minutes) && minutes >= 0 && minutes <= 1440 && (key !== "refresh" || minutes > 0);
}

function effectiveTimings(state, def) {
  return {
    refresh: state.timings?.refresh ?? def.refreshMinutes,
    failed: state.timings?.failed ?? def.failedCooldownMinutes ?? 3,
    abandon: state.timings?.abandon ?? def.abandonCooldownMinutes ?? 8,
  };
}

export function bountyTimerSettings(player, key, minutes, def = boards[0]) {
  if (!def || (key !== undefined && !validBountyMinutes(key, minutes))) return undefined;
  const { state, tick } = readBountyBoard(player, def);
  if (key !== undefined) {
    state.timings = { ...state.timings, [key]: minutes };
    if (key === "refresh") rescheduleRefresh(state, tick, minutes);
    save(player, state, def);
  }
  return effectiveTimings(state, def);
}

/** The named board, or all of them without an ID. */
export const bountyBoards = id => id === undefined ? boards : boards.filter(def => def.id === id);

function noticeFailure(player, bounty, def) {
  addReputation(player, -(bounty.failReputation ?? 0), def);
  notifyBounty(player, bounty, "bounty_failed", bounty.toastId?.replace(/^b/, "f"), bounty.failToast);
}

function notifyBounty(player, bounty, heading, toastId, own) {
  const headingKey = own?.headingKey ?? `tzgq.ui.${heading}`;
  const titleKey = own?.nameKey ?? bounty.quest.titleKey;
  const icon = bounty.iconTexture?.length <= BTB_SLOT_ICON_LEN ? bounty.iconTexture : undefined;
  if (!notify(player, { titleKey, icon, headingKey, toastId, bounty: true })) {
    player.sendMessage({ rawtext: [{ translate: headingKey }, { text: "\n" }, { translate: titleKey }] });
  }
}

export function readBountyBoard(player, def = boards[0], tick = now()) {
  if (!def) return undefined;
  const snapshots = caches.get(def);
  const current = snapshot(player, tick, def);
  if (current.board) return current.board;
  const { state } = current;
  let reputation = getScore(player, objective(def));
  let benefits = boardBenefits(def, reputation);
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
  refreshBoard(state, def, tick, benefits, offers.get(def), qualifies, bounty => failed.push(bounty));
  const raw = JSON.stringify(state);
  if (current.raw !== raw) save(player, state, def, raw);
  for (const bounty of failed) noticeFailure(player, bounty, def);
  if (failed.length) {
    const saved = snapshots.get(player.id).state;
    reputation = getScore(player, objective(def));
    benefits = boardBenefits(def, reputation);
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
    if (changed) save(player, saved, def);
  }
  const latest = snapshots.get(player.id);
  latest.board = { state: latest.state, tick, reputation, benefits, qualifies };
  return latest.board;
}

export function activeBountyCampaign(player, includeReady = false) {
  if (!bountyEnabled) return undefined;
  const tick = now();
  const wanted = slot => slot.state === "active" || includeReady && slot.state === "ready";
  // Boards without an accepted bounty are not refreshed here.
  const open = boards.filter(def => snapshot(player, tick, def).state.slots.some(wanted))
    .map(def => ({ def, ...readBountyBoard(player, def, tick) }));
  if (!open.length) return undefined;
  const ready = includeReady && open.some(({ state }) => state.slots.some(slot => slot.state === "ready"));
  const parts = open.map(({ def }) => caches.get(def).get(player.id));
  let cache = contexts.get(player.id);
  if (!cache) contexts.set(player.id, cache = {});
  const last = cache[ready];
  if (last?.parts.length === parts.length && last.parts.every((part, i) => part === parts[i])) return last.context;
  const quests = [], owners = new Map();
  for (const { def, state } of open) for (const slot of state.slots) {
    if (!wanted(slot)) continue;
    if (!bountyOffer(slot, def)) continue; // @addons
    const entry = offers.get(def).get(slot.bountyId);
    if (!entry || !slot.record) continue;
    const id = bountyQuestId(def, slot.instance);
    quests.push({ ...entry.quest, id, bountyId: entry.id, detailId: entry.detailId });
    owners.set(id, { def, state, instance: slot.instance });
  }
  if (!quests.length) return undefined;
  const events = indexCampaignEvents(quests);
  const exploration = quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "reach_dimension" || condition.type === "reach_biome")
    .map(condition => ({ quest, condition })));
  const campaign = {
    id: BOUNTY_CAMPAIGN, titleKey: open[0].def.titleKey, progressMode: "solo", quests,
    chapters: [{ id: "bounty", pages: [], completionToast: "off" }],
    questsById: new Map(quests.map(quest => [quest.id, quest])), successors: new Map(),
    ...events, pollConditions: [...events.pollConditions, ...exploration],
  };
  const instanceSlot = id => {
    const owner = owners.get(id);
    return owner?.state.slots.find(slot => slot.instance === owner.instance);
  };
  const scope = {
    owner: player, id: player.id, parts: ["solo", BOUNTY_CAMPAIGN],
    bountyRecord: id => instanceSlot(id)?.record,
    saveBountyRecord: (id, record) => {
      const slot = instanceSlot(id);
      if (!slot) throw Error("Bounty instance is gone");
      slot.record = record;
      const completedNow = slot.state === "active" && record.complete;
      if (completedNow) slot.state = "ready";
      const { def, state } = owners.get(id);
      save(player, state, def);
      if (completedNow) {
        const offer = offers.get(def).get(slot.bountyId);
        notifyBounty(player, offer, "bounty_complete", offer.toastId, offer.quest.toast);
      }
    },
  };
  const context = { campaign, scope };
  cache[ready] = { parts, context };
  return context;
}

export function bountyDeath(player) {
  if (!bountyEnabled || player?.typeId !== "minecraft:player") return;
  for (const def of boards) {
    const { state } = snapshot(player, now(), def);
    const failed = [];
    for (const slot of state.slots) {
      const bounty = offers.get(def).get(slot.bountyId);
      if (!bountyOffer(slot, def)) continue; // @addons
      if (slot.state === "active" && bounty?.noDeath) {
        slot.state = "failed";
// @signs-begin
        // A deadline left on a failed bounty means that time ran out.
        delete slot.deadline;
// @signs-end
        failed.push(bounty);
      }
    }
    if (!failed.length) continue;
    save(player, state, def);
    for (const bounty of failed) noticeFailure(player, bounty, def);
  }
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

export function bountyRerollStatus(player, { state, benefits, qualifies }, only, def = boards[0]) {
  const { cost } = def.reroll;
  const amount = discountedCost(cost, benefits.discount);
  const affordable = pay(player, cost, amount, false);
  const canReroll = affordable && rerollSlots(state, def, benefits.slots, qualifies, only).length > 0;
  return { amount, affordable, canReroll };
}

export function rerollBounties(player, only, def = boards[0]) {
  if (!bountyAvailable(player, def) || !def.reroll) return false;
  const { state, tick, benefits, qualifies } = readBountyBoard(player, def);
  const slots = rerollSlots(state, def, benefits.slots, qualifies, only);
  const { cost } = def.reroll;
  if (!slots.length) return false;
  const next = { ...state, slots: state.slots.map(slot => ({ ...slot })) };
  // A full refresh starts a new passive period; filling one slot does not.
  if (only === undefined) rescheduleRefresh(next, tick, effectiveTimings(state, def).refresh);
  fillOffers(next, def, slots, qualifies);
  const raw = JSON.stringify(next);
  // Bedrock string dynamic properties are limited to 32767 UTF-8 bytes.
  if (encodeURIComponent(raw).replace(/%[0-9A-F]{2}/g, "_").length > 32767) return false;
  const undo = [];
  try {
    if (!pay(player, cost, discountedCost(cost, benefits.discount), undo)) return false;
    save(player, next, def, raw);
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

export function bountyOffer(slot, def = boards[0]) {
  if (slot?.bountyId && def.missingAddons?.(slot.bountyId).length) return undefined; // @addons
  return offers.get(def).get(slot?.bountyId);
}

// @journal-begin
export function toggleBountyLock(player, index, instance, def = boards[0]) {
  if (!bountyAvailable(player, def)) return false;
  const { state, benefits } = readBountyBoard(player, def);
  const slot = state.slots[index];
  if (index >= benefits.slots || slot?.state !== "offered" || slot.instance !== instance || !bountyOffer(slot, def)) return false;
  if (state.lock === instance) delete state.lock;
  else state.lock = instance;
  save(player, state, def);
  return true;
}
// @journal-end
export function acceptBounty(player, index, instance, def = boards[0]) {
  if (!bountyAvailable(player, def)) return false;
  const { state, tick, benefits } = readBountyBoard(player, def);
  if (index >= benefits.slots || !acceptOffer(state, def, index, instance, bountyOffer(state.slots[index], def), tick)) return false;
  save(player, state, def);
  return true;
}

export function abandonBounty(player, index, instance, def = boards[0]) {
  const { state, tick } = readBountyBoard(player, def);
  const slot = state.slots[index];
  if (!slot || (slot.state !== "active" && slot.state !== "failed") || slot.instance !== instance) return false;
  if (!bountyOffer(slot, def)) return false; // @addons
  const penalty = slot.state === "active" ? bountyOffer(slot, def).abandonReputation ?? 0 : 0;
  const timings = effectiveTimings(state, def);
  cooldown(state, index, tick, slot.state === "failed" ? timings.failed : timings.abandon);
  save(player, state, def);
  addReputation(player, -penalty, def);
  return true;
}

export function finishBounty(player, index, instance, def = boards[0]) {
  const { state, tick } = readBountyBoard(player, def);
  const slot = state.slots[index], bounty = bountyOffer(slot, def);
  if (!bounty) return false; // @addons
  if (slot?.state !== "ready" || slot.instance !== instance || !bounty.quest.rewards.every(
    reward => ["claimed", "pending"].includes(slot.record.rewards[reward.id]?.state))) return false;
// @journal-begin
  state.completed = (state.completed ?? 0) + 1;
// @journal-end
  cooldown(state, index, tick, def.cooldownMinutes);
  save(player, state, def);
  addReputation(player, bounty.reputation, def);
  return true;
}
