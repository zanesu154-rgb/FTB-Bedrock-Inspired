import { ActionFormData } from "@minecraft/server-ui";
import { system, world } from "@minecraft/server";
import { createProgressSnapshot, requiredQuest, scopeFor, stateFor } from "../progress/store.js";
import { adminStates, applyState, logChange, resultMessage } from "./index.js";
import { ui } from "../ui/session.js";

const wait = ticks => new Promise(resolve => system.runTimeout(resolve, ticks));

/** The chat window is still open right after a command, so the first tries can be refused. */
async function show(form, player) {
  for (let attempt = 0; attempt < 30 && player.isValid; attempt++) {
    const response = await form.show(player);
    if (response.cancelationReason !== "UserBusy") return response.canceled ? undefined : response.selection;
    await wait(5);
  }
}

/** Shows one button per row. Returns the chosen row, "back", or undefined when closed. */
async function pick(player, title, rows, label, { body, back } = {}) {
  const form = new ActionFormData().title(title);
  if (body) form.body(body);
  for (const row of rows) form.button(label(row));
  if (back) form.button(ui("admin_back"));
  const choice = await show(form, player);
  if (choice === undefined) return undefined;
  return choice < rows.length ? rows[choice] : "back";
}

const joined = (...parts) => ({ rawtext: parts.flatMap((part, index) => index ? [{ text: " · " }, part] : [part]) });
const HELP = { quest: ["open", "claimable", "completed", "reset"], chapter: ["open", "quests"] };
const help = kind => ({ rawtext: HELP[kind].flatMap(line => [ui(`admin_help_${kind}_${line}`), { text: "\n" }]) });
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
          { body: ui("admin_pick_campaign"), back: others.length > 0 });
        if (!chosen) return;
        if (chosen === "back") { step = "player"; continue; }
        campaign = chosen;
      }
      step = "chapter";
    } else if (step === "chapter") {
      const view = overview(target, campaign);
      const back = others.length > 0 || campaigns.size > 1;
      const chosen = await pick(player, { translate: campaign.titleKey }, campaign.chapters, row => {
        if (!view) return { translate: row.titleKey };
        const { done, total } = view.snapshot.progress(row.id);
        return joined({ translate: row.titleKey }, ui(view.snapshot.chapter(row.id) ? "admin_unlocked" : "admin_locked"), { text: `${done}/${total}` });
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
        const parts = [{ translate: row.titleKey }, ui("admin_state_" + stateFor(view.scope, campaign, row, undefined, view.snapshot))];
        if (!requiredQuest(row)) parts.push(ui("admin_optional"));
        return joined(...parts);
      }, { body: ui("admin_pick_quest"), back: true });
      if (!chosen) return;
      if (chosen === "back") { step = "chapter"; continue; }
      const kind = chosen === WHOLE ? "chapter" : "quest";
      const entry = chosen === WHOLE ? chapter : chosen;
      const state = await pick(player, { translate: entry.titleKey }, adminStates, row => ui("admin_" + row),
        { body: help(kind), back: true });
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
  return (await pick(player, { translate: entry.titleKey }, [state], row => ui("admin_" + row), { body: ui("admin_confirm"), back: true })) === state;
}

export function openAdminForm(player, campaigns) {
  run(player, campaigns).catch(error => {
    console.warn(`[TZGQ] Admin form failed: ${error}`);
    if (player.isValid) player.sendMessage(ui("error"));
  });
}
