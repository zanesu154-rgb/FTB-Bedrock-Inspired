import { resolveMessage } from "../i18n/messages";

// These short, page-specific labels are injected only into journal packs.
// Keeping their sources in the regular dictionaries includes them in review.
const labels = ["all_quests", "all", "done", "active", "locked", "claimable", "tasks", "rewards", "auto", "read", "verify", "submit", "related", "flowchart", "board_info", "lock", "unlock", "limit", "cancel", "inspect", "claim_all", "cost", "threshold", "waiting", "refresh", "refresh_now", "points"];

export function journalLang(locale: string): Record<string, string> {
  return Object.fromEntries(labels.map(id => [
    id === "waiting" ? "tzgq.ui.bounty_waiting" : "tzgq.ui.journal_" + id, resolveMessage("ui.journal." + id, locale).value,
  ]));
}
