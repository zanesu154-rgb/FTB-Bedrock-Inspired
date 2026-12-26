import { settleAdmin } from "../conditions/index.js";
import { closedByRoute, createProgressSnapshot, forceChapter, hasPendingIntent, scopeFor, transact } from "../progress/store.js";
import { system, world } from "@minecraft/server";
import { ui } from "../ui/session.js";

// Administrators change progress by hand. docs/spec/admin-commands.md
export const adminStates = ["locked", "unlocked", "claimable", "completed", "reset"];
const QUESTS_PER_TICK = 20;

/** Finds a quest or chapter by ID. Returns { campaign, entry } or { problem, detail }. */
export function findTarget(campaigns, kind, id, campaignId) {
  if (campaignId !== undefined && !campaigns.has(campaignId)) return { problem: "admin_no_campaign", detail: campaignId };
  const found = [];
  for (const campaign of campaigns.values()) {
    if (campaignId !== undefined && campaign.id !== campaignId) continue;
    const entry = kind === "quest" ? campaign.questsById.get(id) : campaign.chapters.find(chapter => chapter.id === id);
    if (entry) found.push({ campaign, entry });
  }
  if (!found.length) return { problem: kind === "quest" ? "admin_no_quest" : "admin_no_chapter", detail: id };
  if (found.length > 1) return { problem: "admin_ambiguous", detail: found.map(({ campaign }) => campaign.id).join(", ") };
  return found[0];
}

const clear = record => {
  for (const field of Object.keys(record)) if (field !== "version" && field !== "revision") delete record[field];
  Object.assign(record, { complete: false, conditions: {}, rewards: {} });
};
const conditionsMet = (quest, record) => quest.conditions.length > 0 && quest.conditions.every(entry => record.conditions[entry.id]?.done);

/** "changed", "completed" (now complete, so followers may open) or "pending" (a reward is being handed out). */
export function changeQuest(scope, campaign, quest, state, snapshot) {
  return transact(scope, campaign, quest, (record, save) => {
    if (hasPendingIntent(record)) return "pending";
    if (state === "claimable" || state === "completed") {
      delete record.admin;
      delete record.awaitingUnlock;
      delete record.readyToast;
      delete record.claimedAt;
      record.complete = true;
      record.conditions = Object.fromEntries(quest.conditions.map(entry => [entry.id, { count: entry.count ?? 1, done: true }]));
      record.rewards = state === "claimable" ? {} : Object.fromEntries(quest.rewards.map(entry => [entry.id, { state: "claimed" }]));
      if (state === "completed" || !quest.rewards.length) record.claimedAt = Date.now();
      save();
      return "completed";
    }
    // A finished quest has to be undone first. Counts of an unfinished one stay.
    if (state === "reset" || record.complete || record.cycle) clear(record);
    if (state !== "reset") record.admin = state;
    if (state === "unlocked" && conditionsMet(quest, record)) {
      // Everything was already done while the quest was locked.
      record.complete = true;
      delete record.awaitingUnlock;
      if (!quest.rewards.length) record.claimedAt = Date.now();
    }
    save();
    return record.complete ? "completed" : "changed";
  }, snapshot) ?? "pending";
}

/** Everyone who shares this progress and is online. */
function sharing(campaign, scope, player) {
  if (campaign.progressMode !== "team") return [player];
  return world.getAllPlayers().filter(other => {
    try { return scopeFor(other, campaign)?.id === scope.id; } catch { return false; }
  });
}

/**
 * Applies one state for each player, a few quests per tick.
 * done({ players, quests, skipped, pending, problem, detail }) runs once at the end.
 */
export function applyState({ campaign, kind, entry, state, players, sender }, done) {
  const total = { players: 0, quests: 0, skipped: 0, pending: 0, problem: undefined, detail: undefined };
  const chapterId = kind === "chapter" ? entry.id : entry.chapterId;
  const missing = campaign.missingAddons?.(chapterId); // @addons
  if (missing?.length) return done({ ...total, problem: "admin_missing_addons", detail: missing.join(", ") }); // @addons
  const seen = new Set();
  const jobs = [];
  for (const player of players) {
    if (!player?.isValid) continue;
    const scope = scopeFor(player, campaign);
    if (!scope) {
      total.problem ??= "admin_no_team";
      total.detail ??= player.name;
      continue;
    }
    // A team shares one record.
    if (seen.has(scope.id)) continue;
    seen.add(scope.id);
    jobs.push({ player, scope });
  }
  const whole = kind === "chapter" && !["locked", "unlocked"].includes(state);
  const quests = kind === "quest" ? [entry] : whole ? campaign.quests.filter(quest => quest.chapterId === entry.id) : [];

  const finishJob = ({ player, scope, completed }) => {
    if (!player.isValid) return;
    const quiet = state === "completed";
    settleAdmin(player, campaign, scope, createProgressSnapshot(scope, campaign), completed, quiet);
    total.players++;
    for (const other of sharing(campaign, scope, player)) {
      if (other.isValid && other.id !== sender?.id && state !== "claimable") other.sendMessage(ui("admin_notice"));
    }
  };
  const step = () => {
    try {
      const job = jobs[0];
      if (!job) return done(total);
      if (!job.player.isValid) {
        jobs.shift();
        return system.run(step);
      }
      const snapshot = createProgressSnapshot(job.scope, campaign);
      if (!job.started) {
        job.started = true;
        job.queue = [...quests];
        job.completed = [];
        if (kind === "chapter" && (state !== "claimable" && state !== "completed")) {
          forceChapter(job.scope, campaign, entry.id, state === "reset" ? undefined : state);
        }
      }
      for (const quest of job.queue.splice(0, QUESTS_PER_TICK)) {
        // Of quests where only one can be chosen, a whole chapter keeps the choice, or takes the first.
        if (whole && state !== "reset" && closedByRoute(snapshot, quest.id)) {
          total.skipped++;
          continue;
        }
        const result = changeQuest(job.scope, campaign, quest, state, snapshot);
        if (result === "pending") total.pending++;
        else total.quests++;
        if (result === "completed") job.completed.push(quest);
      }
      if (!job.queue.length) {
        jobs.shift();
        finishJob(job);
      }
      if (jobs.length) system.run(step);
      else done(total);
    } catch (error) {
      console.warn(`[TZGQ] Admin change failed: ${error}`);
      done({ ...total, problem: "error" });
    }
  };
  step();
}

/** The lines shown to whoever ran the command. */
export function resultMessage(result, { kind, entry, state }) {
  const lines = [];
  if (result.players) {
    lines.push({ translate: "tzgq.ui.admin_done", with: { rawtext: [
      { translate: entry.titleKey }, { translate: `tzgq.ui.admin_${state}` }, { text: String(result.players) }] } });
    if (kind === "chapter" && result.quests) lines.push(ui("admin_done_quests", String(result.quests)));
  }
  if (result.skipped) lines.push(ui("admin_skipped", String(result.skipped)));
  if (result.pending) lines.push(ui("admin_pending", String(result.pending)));
  if (result.problem) lines.push(result.detail === undefined ? ui(result.problem) : ui(result.problem, result.detail));
  if (!lines.length) lines.push(ui("admin_no_player"));
  return { rawtext: lines.flatMap((line, index) => index ? [{ text: "\n" }, line] : [line]) };
}

export function logChange(actor, { campaign, entry, state }, players) {
  console.log(`[TZGQ] ${actor} set ${campaign.id}/${entry.id} to ${state} for ${players.map(player => player.name).join(", ")}`);
}
