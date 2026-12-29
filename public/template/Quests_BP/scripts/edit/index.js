import { BlockTypes, CommandPermissionLevel, EntityTypes, ItemTypes, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { inspect, settleEdited } from "../conditions/index.js";
import { keepMissedRewards, scopeFor, touchProgress } from "../progress/store.js";
import { invalidateQuestBook } from "../ui/chest.js";
import { dropEdit, loadEdits, storeDraft, takeNewPack } from "./store.js";

// Editing quests in the game. docs/spec/ingame-editor.md
export function mayEdit(player) {
  try {
    return player.commandPermissionLevel >= CommandPermissionLevel.GameDirectors;
  } catch {
    return false;
  }
}

function known(kind, id) {
  try {
    return (kind === "item" ? ItemTypes : kind === "block" ? BlockTypes : EntityTypes).get(id) !== undefined;
  } catch {
    return false;
  }
}

/** Finishes what a change made easy enough. Progress of players who are away is settled when they join. */
export function settlePlayer(player, only) {
  for (const campaign of campaigns.values()) {
    if (only && campaign !== only || !only && !campaign.quests.some(quest => quest.edited || quest.settled)) continue;
    try {
      const scope = scopeFor(player, campaign);
      if (!scope) continue;
      // First: what is finished only now has every reward to give.
      keepMissedRewards(scope, campaign);
      settleEdited(player, campaign, scope);
      if (only) inspect(player, campaign, scope);
    } catch (error) {
      console.warn(`[TZGQ] ${error}`);
    }
  }
}

function refresh(campaign) {
  for (const player of world.getAllPlayers()) {
    try {
      invalidateQuestBook(player.id);
      const scope = scopeFor(player, campaign);
      // Whatever remembers the old quest has to read it again.
      if (scope) touchProgress(scope);
    } catch (error) {
      console.warn(`[TZGQ] ${error}`);
    }
    settlePlayer(player, campaign);
  }
}

/** Returns the problems, or an empty list once every player has the new quest. */
export function saveEdit(player, campaign, quest, draft, version) {
  if (!mayEdit(player)) return [{ code: "no_permission" }];
  let locale;
  try { locale = player.clientSystemInfo?.locale; } catch { /* Not known yet. */ }
  const problems = storeDraft(campaign, quest, draft, version, known, locale);
  if (problems.length) return problems;
  console.log(`[TZGQ] ${player.name} edited ${campaign.id}/${quest.id}`);
  refresh(campaign);
  return [];
}

export function restoreQuest(player, campaign, quest) {
  if (!mayEdit(player)) return [{ code: "no_permission" }];
  dropEdit(campaign, quest);
  console.log(`[TZGQ] ${player.name} restored ${campaign.id}/${quest.id}`);
  refresh(campaign);
  return [];
}

/** The quests of a newer pack instead of everything that was changed in this world. */
export function useNewPack(player) {
  if (!mayEdit(player)) return [{ code: "no_permission" }];
  for (const campaign of takeNewPack()) refresh(campaign);
  console.log(`[TZGQ] ${player.name} removed the changes of this world`);
  return [];
}

world.afterEvents.worldLoad.subscribe(() => {
  const count = loadEdits();
  if (count) console.log(`[TZGQ] ${count} quests were changed in this world`);
});
