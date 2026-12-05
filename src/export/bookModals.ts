import { MODAL_ROWS, NO_TEAM_MODAL } from "./contract";
import type { Action } from "./layout";

export type ModalButton = { label: string; action: Action; icon?: string };
export type BookModal = { tag: string; title: string; body?: string; rows: ModalButton[]; footer: ModalButton[] };

export function modalTag(name: string) {
  return `|modal:${name}|`;
}

export const backButton: ModalButton = { label: "tzgq.ui.back", action: { kind: "modal_close" } };

export function createBookModals(): BookModal[] {
  return [{ tag: NO_TEAM_MODAL, title: "tzgq.ui.book", body: "tzgq.ui.no_team", rows: [], footer: [backButton] }];
}

export function modalButtons(modal: BookModal) {
  return [
    ...modal.rows.map((entry, offset) => ({ ...entry, offset })),
    ...modal.footer.map((entry, index) => ({ ...entry, offset: MODAL_ROWS + index })),
  ];
}
