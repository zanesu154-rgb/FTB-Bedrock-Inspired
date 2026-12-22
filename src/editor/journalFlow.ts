import type { QuestState } from "../export/contract";
import { JOURNAL_FLOW_SLOTS, JOURNAL_RIBBONS } from "../export/journal";
import type { BuiltPage } from "../export/layout";
import type { Chapter, Quest, QuestVisibility } from "../schema/quest";

// Mirror of chest.js. These read-only slots survive clicks on the corresponding
// buttons. Keep the tags identical so the exported gates drive both views.
export function flowNodeTag(index: number, visibility: QuestVisibility, status: QuestState, selected: boolean) {
  const n = index % JOURNAL_FLOW_SLOTS.group;
  if (visibility === "hidden") return "";
  if (visibility === "secret") return "|q" + n + "|";
  const badge = status === "locked" ? "l" : status === "claimable" ? "r" : status === "complete" ? "c" : "";
  return (selected ? "|s" : "|n") + n + "||v" + n + "|" + (badge ? "|" + badge + n + "|" : "");
}

export function flowNavigationTag(prev: boolean, next: boolean, ribbons: string[]) {
  return (prev ? "|prev|" : "") + (next ? "|next|" : "") + ribbons.map((ribbon, i) =>
    ribbon === "hidden" ? "" : (ribbon === "selected" ? "|s" : "|r") + i + "|").join("");
}

type FlowSlot = {
  index: number;
  data: string;
  label: string;
  questId?: string;
  ribbonId?: string;
  flowAction?: "close" | "prev" | "next";
  activate?: () => void;
};

export type FlowView = { page: BuiltPage; rootData: string; slots: FlowSlot[] };

export function journalFlowView(page: BuiltPage, chapters: Chapter[], selected: Quest, actions: {
  visibility: (quest: Quest) => QuestVisibility;
  status: (quest: Quest) => QuestState;
  unlocked: (chapter: Chapter) => boolean;
  text: (key: string) => string;
  navigate: (chapterId: string, pageId: string) => void;
  pick: (quest: Quest) => void;
  close: () => void;
}): FlowView {
  const offsets = JOURNAL_FLOW_SLOTS;
  const d = page.detailStart!;
  const slots: FlowSlot[] = [];
  // Like PackagePreview's other scenes, slots[0] corresponds to collection_index 1.
  const write = (slot: number, data: string, button?: Partial<FlowSlot>) => {
    slots[slot - 1] = { index: slot - 1, data, label: "", ...button };
  };
  for (const [i, quest] of page.flow!.nodes.entries()) {
    const vis = actions.visibility(quest);
    const group = d + offsets.states + Math.floor(i / offsets.group);
    const tag = flowNodeTag(i, vis, actions.status(quest), quest.id === selected.id);
    write(group, (slots[group - 1]?.data ?? "") + tag);
    if (vis === "visible") {
      write(i + 1, "|enabled|", { questId: quest.id, label: actions.text(quest.titleKey), activate: () => actions.pick(quest) });
    } else write(i + 1, "|disabled|");
  }
  write(d + offsets.close, "|enabled|", { label: actions.text("tzgq.ui.close"), flowAction: "close", activate: actions.close });
  const pages = chapters.find(chapter => chapter.id === page.chapterId)!.pages;
  const index = pages.findIndex(p => p.id === page.pageId);
  for (const direction of ["prev", "next"] as const) {
    const target = pages[index + (direction === "prev" ? -1 : 1)];
    write(d + offsets[direction], target ? "|enabled|" : "|disabled|", {
      flowAction: direction,
      label: actions.text("tzgq.ui." + direction),
      activate: target && (() => actions.navigate(page.chapterId, target.id)),
    });
  }
  const ribbons = chapters.slice(0, JOURNAL_RIBBONS).map((chapter, i) => {
    const enabled = actions.unlocked(chapter);
    const state = !enabled && chapter.hiddenUntilUnlocked ? "hidden" : chapter.id === page.chapterId ? "selected" : "ribbon";
    write(d + offsets.ribbon + i, enabled ? "|enabled|" : "|disabled|", {
      label: actions.text(chapter.titleKey), ribbonId: chapter.id,
      activate: enabled ? () => actions.navigate(chapter.id, chapter.pages[0].id) : undefined,
    });
    return state;
  });
  write(d + offsets.navigation, flowNavigationTag(index > 0, index < pages.length - 1, ribbons));
  return { page, slots, rootData: "|flow:" + page.layoutId + "|" };
}
