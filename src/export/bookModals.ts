import { MODAL_ROWS, NO_TEAM_MODAL } from "./contract";
import type { QuestConfig } from "../schema/quest";
import type { Action } from "./layout";

export type ModalButton = { label: string; action: Action; icon?: string };
export type BookModal = { tag: string; title: string; body?: string; rows: ModalButton[]; footer: ModalButton[] };

export function modalTag(name: string) {
  return `|modal:${name}|`;
}

export const backButton: ModalButton = { label: "tzgq.ui.back", action: { kind: "modal_close" } };

export function createBookModals(config?: QuestConfig): BookModal[] {
  const modals: BookModal[] = [{ tag: NO_TEAM_MODAL, title: "tzgq.ui.book", body: "tzgq.ui.no_team", rows: [], footer: [backButton] }];
  modals.push({
    tag: modalTag("claim_all"), title: "tzgq.ui.claim_all", body: "tzgq.ui.batch_prompt", rows: [],
    footer: [{ label: "tzgq.ui.confirm", action: { kind: "modal_claim_all" } }, backButton],
  });
  const campaigns = config?.campaigns.map(campaign => ({
    label: campaign.titleKey,
    icon: [...campaign.chapters].sort((a, b) => a.order - b.order)[0]?.icon,
    action: { kind: "modal_campaign", id: campaign.id },
  })) ?? [];
  return [...modals, ...paginateModal("campaign", "tzgq.ui.choose_campaign", campaigns)];
}

export function paginateModal(name: string, title: string, rows: ModalButton[]): BookModal[] {
  const count = Math.max(1, Math.ceil(rows.length / MODAL_ROWS));
  const tag = (index: number) => modalTag(index === 0 ? name : `${name}:${index}`);
  return Array.from({ length: count }, (_, index) => ({
    tag: tag(index), title, rows: rows.slice(index * MODAL_ROWS, (index + 1) * MODAL_ROWS),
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
