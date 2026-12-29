import { MODAL_ROWS, NO_TEAM_MODAL } from "./contract";
import type { LangPack } from "../schema/lang";
import type { QuestConfig } from "../schema/quest";
import type { Action } from "./layout";

export type ModalButton = { label: string; action: Action; icon?: string };
/** `anchor` marks the compact prerequisite / follow-up list that opens beside the detail's left or right arrow. */
export type BookModal = { tag: string; title: string; body?: string; rows: ModalButton[]; footer: ModalButton[]; anchor?: "left" | "right" };

export function modalTag(name: string) {
  return `|modal:${name}|`;
}

export const backButton: ModalButton = { label: "tzgq.ui.back", action: { kind: "modal_close" } };

export const selectedSeriesKey = (titleKey: string) => `tzgq.series.selected.${titleKey}`;

export function addSelectedSeriesLanguage(lang: LangPack, config: QuestConfig, journal = false) {
  const titles = config.campaigns.map(campaign => campaign.titleKey);
  titles.push(...(config.bounties ?? []).map(board => board.titleKey));
  for (const title of titles) {
    for (const locale of ["en_US", "zh_CN"] as const) {
      const name = lang[locale][title] ?? lang.en_US[title] ?? title;
      // Journal paints the marker with the label colour, so the string stays free of §a.
      lang[locale][selectedSeriesKey(title)] = journal ? `${name} <` : `${name}§a <§r`;
    }
  }
}

export function createBookModals(config?: QuestConfig, journal = false): BookModal[] {
  const modals: BookModal[] = [{ tag: NO_TEAM_MODAL, title: "tzgq.ui.book", body: "tzgq.ui.no_team", rows: [], footer: [backButton] }];
  modals.push({ tag: modalTag("no_chapter"), title: "tzgq.ui.book", body: "tzgq.ui.no_chapter", rows: [], footer: [
    { label: "tzgq.ui.switch_campaign", action: { kind: "modal_page", id: modalTag("campaign") } }, backButton,
  ] });
  if (!journal) modals.push({
    tag: modalTag("claim_all"), title: "tzgq.ui.claim_all", body: "tzgq.ui.batch_prompt", rows: [],
    footer: [{ label: "tzgq.ui.confirm", action: { kind: "modal_claim_all" } }, backButton],
  });
  const campaigns = config?.campaigns.map(campaign => ({
    label: campaign.titleKey,
    icon: campaign.progressMode === "team"
      ? "textures/ui/creator_icon"
      : [...campaign.chapters].sort((a, b) => a.order - b.order)[0]?.icon,
    action: { kind: "modal_campaign", id: campaign.id },
  })) ?? [];
  for (const board of config?.bounties ?? []) campaigns.push({ label: board.titleKey, icon: board.icon, action: { kind: "modal_bounty", id: board.id } });
  // In the journal the left page replaces graph list and navigation dialogs.
  if (journal) return [...modals, ...paginateModal("campaign", "tzgq.ui.choose_campaign", campaigns)];
  const lists = config?.campaigns.flatMap(campaign => campaign.chapters.flatMap(chapter => {
    const rows = chapter.pages.flatMap(page => campaign.quests
      .filter(quest => quest.chapterId === chapter.id && quest.pageId === page.id)
      .map(quest => ({ label: quest.titleKey, icon: quest.icon, action: { kind: "modal_quest", id: quest.id } })));
    return paginateModal(listName(campaign.id, chapter.id), chapter.titleKey, rows);
  })) ?? [];
  const navLists = config?.campaigns.flatMap(campaign => {
    const byId = new Map(campaign.quests.map(quest => [quest.id, quest]));
    const successors = new Map<string, typeof campaign.quests>();
    for (const quest of campaign.quests) {
      for (const dep of quest.deps) {
        const list = successors.get(dep) ?? [];
        list.push(quest);
        successors.set(dep, list);
      }
    }
    return campaign.quests.flatMap(quest => {
      const modalsForQuest: BookModal[] = [];
      // Several targets open a compact list beside the arrow; a single one jumps directly (docs/spec/ftb-parity.md §3).
      const deps = quest.deps.map(id => byId.get(id)).filter((q): q is NonNullable<typeof q> => Boolean(q))
        .map(q => ({ label: q.titleKey, icon: q.icon, action: { kind: "modal_quest" as const, id: q.id } }));
      if (deps.length >= 2) modalsForQuest.push(...paginateModal(depsListName(campaign.id, quest.id), "tzgq.ui.prev_quests", deps, "left"));
      const next = successors.get(quest.id) ?? [];
      if (next.length >= 2) {
        const rows = next.map(q => ({ label: q.titleKey, icon: q.icon, action: { kind: "modal_quest" as const, id: q.id } }));
        modalsForQuest.push(...paginateModal(nextListName(campaign.id, quest.id), "tzgq.ui.next_quests", rows, "right"));
      }
      return modalsForQuest;
    });
  }) ?? [];
  // Quests changed in the game can have other quests before them: the script fills in these rows. A list is as high
  // as its rows, so there is one for every number of quests; a single quest opens directly.
  if (config?.ingameEditing) for (let count = 2; count <= MODAL_ROWS; count++) {
    const blank = Array.from({ length: count }, () => ({ label: "tzgq.ui.edit", action: { kind: "modal_quest" as const, id: "" } }));
    navLists.push(...paginateModal(`deps:*${count}`, "tzgq.ui.prev_quests", blank, "left"), ...paginateModal(`next:*${count}`, "tzgq.ui.next_quests", blank, "right"));
  }
  return [...modals, ...paginateModal("campaign", "tzgq.ui.choose_campaign", campaigns), ...lists, ...navLists];
}

export function listName(campaignId: string, chapterId: string) {
  return `list:${campaignId}:${chapterId}`;
}

export function depsListName(campaignId: string, questId: string) {
  return `deps:${campaignId}:${questId}`;
}

export function nextListName(campaignId: string, questId: string) {
  return `next:${campaignId}:${questId}`;
}

export function paginateModal(name: string, title: string, rows: ModalButton[], anchor?: BookModal["anchor"]): BookModal[] {
  const count = Math.max(1, Math.ceil(rows.length / MODAL_ROWS));
  const tag = (index: number) => modalTag(index === 0 ? name : `${name}:${index}`);
  return Array.from({ length: count }, (_, index) => ({
    tag: tag(index), title, rows: rows.slice(index * MODAL_ROWS, (index + 1) * MODAL_ROWS), ...(anchor ? { anchor } : {}),
    footer: [
      ...(index ? [{ label: "tzgq.ui.prev", action: { kind: "modal_page", id: tag(index - 1) } }] : []),
      backButton,
      ...(index + 1 < count ? [{ label: "tzgq.ui.next", action: { kind: "modal_page", id: tag(index + 1) } }] : []),
    ],
  }));
}

export function modalButtons(modal: BookModal) {
  return [
    ...modal.rows.map((entry, offset) => ({ ...entry, offset })),
    ...modal.footer.map((entry, index) => ({ ...entry, offset: MODAL_ROWS + index })),
  ];
}
