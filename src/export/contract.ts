import { message } from "../i18n/messages";
/**
 * Template literals the generator must stay aligned with.
 * Schema, preview, and export import these. Do not copy the words elsewhere.
 */

export const LOCKED = "locked";
export const ACTIVE = "active";
export const CLAIMABLE = "claimable";
export const COMPLETE = "complete";

export const QUEST_STATES = [LOCKED, ACTIVE, CLAIMABLE, COMPLETE] as const;
export type QuestState = (typeof QUEST_STATES)[number];
export type EdgeState = typeof LOCKED | typeof ACTIVE | typeof COMPLETE;

export const FRAME_PREFIX = "start_frame_";
export const PROGRESS_MODE_MIGRATION = "Progress mode migration required";

export const UNLOCK_WARNING = message("zh_CN", "ui.unlockWarning", { reason: PROGRESS_MODE_MIGRATION });

export const DETAIL_TOKEN = "TZGQ/v1/starter_detail";

export const DEPENDENCY_DONE_SNIPPET = 'state === "complete" || state === "claimable"';
export const DEPENDENCY_ACTIVE_SNIPPET = 'if (completed(from)) return "active"';
export const STATE_FOR_REWARD_SNIPPET = '? "claimable" : "complete"';
export const STATE_FOR_UNLOCK_SNIPPET = '? "active" : "locked"';
export const CONFIG_DEPS_SNIPPET = "for (const dependency of quest.deps)";
export const CONFIG_KILL_SNIPPET = "condition.entityId";
export const CONFIG_ORDER_SNIPPET = "left.order - right.order";

export const STARTER_BOOK_SETTING = "grantStarterBook";
export const COMPLETION_TOAST_SETTING = "completionToastEnabled";
export const TOAST_STYLE_SETTING = "toastStyle";
export type { ToastStyle } from "../skin/toast";
export const TOAST_MAX_VISIBLE_SETTING = "toastMaxVisible";
export const TOAST_MAX_VISIBLE_MIN = 1;
export const TOAST_MAX_VISIBLE_MAX = 5;
export const TOAST_MAX_VISIBLE_DEFAULT = 5;
export function clampToastMaxVisible(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return TOAST_MAX_VISIBLE_DEFAULT;
  return Math.min(TOAST_MAX_VISIBLE_MAX, Math.max(TOAST_MAX_VISIBLE_MIN, Math.round(value)));
}
export const SETTINGS_SCRIPT = "Quests_BP/scripts/generated/settings.js";

export const OVERLAY_MARKER = "|overlay|";
export const MODAL_ROWS = 8;
export const PIN_START = MODAL_ROWS + 3; // after the pagination footer
export const MODAL_SLOTS = PIN_START + 3;
export const NO_TEAM_MODAL = "|modal:no_team|";
export const CONTAINER_SLOTS = 500;

export const TEMPLATE_CHECKS: { file: string; snippets: string[] }[] = [
  { file: "Quests_BP/scripts/conditions/poll.js", snippets: ["registerPollers", "../generated/pollers.js", "startCore()", "pollEligibility"] },
  { file: "Quests_BP/scripts/conditions/pollCore.js", snippets: ["startPolling", "clearPollState"] },
  { file: "Quests_BP/scripts/conditions/nearbyBlock.js", snippets: ["startNearby", "nearby_block", "pollEligibility"] },
  { file: "Quests_BP/scripts/conditions/nearbyEnergy.js", snippets: ["startEnergy", "nearby_energy", "pollEligibility"] },
  { file: "Quests_BP/scripts/conditions/buildStructure.js", snippets: ["startStructures", "build_structure", "pollEligibility"] },
  { file: "Quests_BP/scripts/conditions/multiblock.js", snippets: ["startMultiblocks", "active_multiblock", "pollEligibility"] },
  { file: "Quests_BP/scripts/conditions/enchanted.js", snippets: ["startEnchanted", "enchanted_item", "pollEligibility"] },
  { file: "Quests_BP/scripts/conditions/structures.js", snippets: ["startStructurePolling", "world.seed", "config.structures", "enter_structure"] },
  { file: "Quests_BP/scripts/ui/chest.js", snippets: ["claimBatch", "excludeFromClaimAll", "modalStart", "bookModals", "pollModal(view)", "entityContainerClosed.subscribe", OVERLAY_MARKER, "const MODAL_ROWS = 8", "|modal:campaign|", "|modal:claim_all|", "|modal:list:", "modal_quest", NO_TEAM_MODAL, "|selected|", "|unavailable|"] },
  { file: SETTINGS_SCRIPT, snippets: [`export const ${STARTER_BOOK_SETTING}`] },
  { file: "Quests_BP/scripts/main.js", snippets: [STARTER_BOOK_SETTING, "giveStarterBook(player)", "playerSpawn.subscribe", "open_book_hint", "useWhileSneaking"] },
  { file: "Quests_BP/scripts/ui/chestDetail.js", snippets: [OVERLAY_MARKER, "claim_all_quest"] },
  { file: "Quests_BP/scripts/generated/layout.js", snippets: ["export const modalStart", "export const bookModals"] },
  { file: "Quests_BP/scripts/admin/commands.js", snippets: ["registerAdminCommands", "tzgq:set_${kind}"] },
  { file: "Quests_BP/scripts/search/form.js", snippets: ["openSearchForm", "../generated/search.js"] },
  { file: "Quests_BP/scripts/search/index.js", snippets: ["findQuests", "describeQuest"] },
  { file: "Quests_BP/scripts/ui/bookUse.js", snippets: ["openSearchForm(player, campaigns"] },
  { file: "Quests_BP/scripts/ui/session.js", snippets: ['tr("tzgq.ui." + id'] },
  {
    file: "Quests_BP/scripts/ui/chestSlots.js",
    snippets: [FRAME_PREFIX, "|batch_disabled|"],
  },
  {
    file: "Quests_BP/scripts/ui/graph.js",
    snippets: [DEPENDENCY_DONE_SNIPPET, DEPENDENCY_ACTIVE_SNIPPET, LOCKED, ACTIVE, CLAIMABLE, COMPLETE],
  },
  {
    file: "Quests_BP/scripts/progress/store.js",
    snippets: [PROGRESS_MODE_MIGRATION, STATE_FOR_REWARD_SNIPPET, STATE_FOR_UNLOCK_SNIPPET, LOCKED, ACTIVE, CLAIMABLE, COMPLETE],
  },
  {
    file: "Quests_BP/scripts/config/index.js",
    snippets: [CONFIG_DEPS_SNIPPET, CONFIG_KILL_SNIPPET, CONFIG_ORDER_SNIPPET],
  },
];

export function dependencyState(from: QuestState, to: QuestState): EdgeState {
  const done = (state: QuestState) => state === COMPLETE || state === CLAIMABLE;
  if (done(from) && done(to)) return COMPLETE;
  if (done(from)) return ACTIVE;
  return LOCKED;
}

/** Mirrors progress/store.js stateFor for preview labels. Rewards still claimable count as claimable. */
export function stateFor(complete: boolean, pendingReward: boolean, unlocked: boolean): QuestState {
  if (complete) return pendingReward ? CLAIMABLE : COMPLETE;
  return unlocked ? ACTIVE : LOCKED;
}
