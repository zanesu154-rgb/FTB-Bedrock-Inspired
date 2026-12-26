import { world } from "@minecraft/server";
import { createProgressSnapshot, requiredQuest, scopeFor, stateFor } from "../progress/store.js";
import { adminStates, applyState, logChange, resultMessage } from "./index.js";
import { inStateColor, pick, stateText } from "../ui/forms.js";
import { ui } from "../ui/session.js";

const joined = (...parts) => ({ rawtext: parts.flatMap((part, index) => index ? [{ text: " · " }, part].flat() : [part].flat()) });
const HELP = { quest: ["open", "claimable", "completed", "reset"], chapter: ["open", "quests"] };
const help = kind => ({ rawtext: HELP[kind].flatMap(line => [ui(`admin_help_${kind}_${line}`), { text: "\n" }]) });
/** What an action does to a quest decides its color. Resetting has none. */
const RESULTS = { locked: "locked", unlocked: "active", claimable: "claimable", completed: "complete" };
const actionLabel = action => RESULTS[action] ? { rawtext: inStateColor(RESULTS[action], ui("admin_" + action)) } : ui("admin_" + action);
const EVERYONE = {}, WHOLE = {};

async function run(player, campaigns) {
  const others = world.getAllPlayers().filter(other => other.id !== player.id);
  let target = player, campaign, chapter;
  let step = others.length ? "player" : "campaign";
  while (player.isValid) {
    if (step === "player") {
      const rows = [player, ...others.filter(other => other.isValid), EVERYONE];
      const chosen = await pick(player, ui("admin_title"), rows, row => row === EVERYONE ? ui("admin_everyone")
        : row === player ? joined(ui("admin_self"), { text: row.name }) : { text: row.name }, { body: ui("admin_pick_player") });
      if (!chosen) return;
      target = chosen;
      step = "campaign";
    } else if (step === "campaign") {
      if (campaigns.size === 1) {
        campaign = [...campaigns.values()][0];
      } else {
        const chosen = await pick(player, ui("admin_title"), [...campaigns.values()], row => ({ translate: row.titleKey }),
          { body: ui("admin_pick_campaign"), back: others.length > 0 && ui("admin_back") });
        if (!chosen) return;
        if (chosen === "back") { step = "player"; continue; }
        campaign = chosen;
      }
      step = "chapter";
    } else if (step === "chapter") {
      const view = overview(target, campaign);
      const back = (others.length > 0 || campaigns.size > 1) && ui("admin_back");
      const chosen = await pick(player, { translate: campaign.titleKey }, campaign.chapters, row => {
        if (!view) return { translate: row.titleKey };
        const { done, total } = view.snapshot.progress(row.id);
        const open = view.snapshot.chapter(row.id);
        return joined({ translate: row.titleKey }, inStateColor(!open ? "locked" : total && done === total ? "complete" : "active",
          ui(open ? "admin_unlocked" : "admin_locked")), { text: `${done}/${total}` });
      }, { body: ui("admin_pick_chapter"), back });
      if (!chosen) return;
      if (chosen === "back") { step = campaigns.size > 1 ? "campaign" : "player"; continue; }
      chapter = chosen;
      step = "quest";
    } else {
      const view = overview(target, campaign);
      const quests = campaign.quests.filter(quest => quest.chapterId === chapter.id);
      const chosen = await pick(player, { translate: chapter.titleKey }, [WHOLE, ...quests], row => {
        if (row === WHOLE) return ui("admin_whole_chapter");
        if (!view) return { translate: row.titleKey };
        const parts = [{ translate: row.titleKey }, stateText(stateFor(view.scope, campaign, row, undefined, view.snapshot))];
        if (!requiredQuest(row)) parts.push(ui("admin_optional"));
        return joined(...parts);
      }, { body: ui("admin_pick_quest"), back: ui("admin_back") });
      if (!chosen) return;
      if (chosen === "back") { step = "chapter"; continue; }
      const kind = chosen === WHOLE ? "chapter" : "quest";
      const entry = chosen === WHOLE ? chapter : chosen;
      const state = await pick(player, { translate: entry.titleKey }, adminStates, actionLabel,
        { body: help(kind), back: ui("admin_back") });
      if (!state) return;
      if (state === "back") continue;
      if (!(await confirmed(player, target, campaign, kind, entry, state))) continue;
      const players = target === EVERYONE ? world.getAllPlayers() : [target].filter(other => other.isValid);
      const change = { campaign, kind, entry, state, players, sender: player };
      logChange(player.name, change, players);
      const result = await new Promise(resolve => applyState(change, resolve));
      const selector = target === EVERYONE ? "@a" : target === player ? "@s" : `"${target.name}"`;
      const command = `/tzgq:set_${kind} ${state} ${entry.id} ${selector} ${campaign.id}`;
      const again = await pick(player, ui("admin_title"), [true], () => ui("admin_more"),
        { body: { rawtext: [resultMessage(result, change), { text: "\n\n" }, ui("admin_command"), { text: `\n${command}` }] } });
      if (!again) return;
    }
  }
}

/** Progress of the chosen player. Nothing for "everyone", or for a player without a team. */
function overview(target, campaign) {
  if (target === EVERYONE || !target.isValid) return undefined;
  const scope = scopeFor(target, campaign);
  return scope && { scope, snapshot: createProgressSnapshot(scope, campaign) };
}

/** Undoing finished quests clears progress, and their rewards can be claimed again. */
async function confirmed(player, target, campaign, kind, entry, state) {
  if (state === "completed" || (kind === "chapter" && state !== "reset" && state !== "claimable")) return true;
  const view = overview(target, campaign);
  const quests = kind === "quest" ? [entry] : campaign.quests.filter(quest => quest.chapterId === entry.id);
  const undone = !view || quests.some(quest => {
    const record = view.snapshot.record(quest.id);
    return view.snapshot.complete(quest.id) || (state === "reset" && Object.keys(record.conditions).length > 0);
  });
  if (!undone) return true;
  return (await pick(player, { translate: entry.titleKey }, [state], actionLabel, { body: ui("admin_confirm"), back: ui("admin_back") })) === state;
}

export function openAdminForm(player, campaigns) {
  run(player, campaigns).catch(error => {
    console.warn(`[TZGQ] Admin form failed: ${error}`);
    if (player.isValid) player.sendMessage(ui("error"));
  });
}
