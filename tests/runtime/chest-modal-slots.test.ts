import { expect, it } from "vitest";
import { MODAL_ROWS, NO_TEAM_MODAL } from "../../src/export/contract";
import { createBookModals } from "../../src/export/bookModals";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

it("opens a modal in the reserved overlay slots and restores the detail marker on close", () => {
  const modalStart = 90;
  const runtime = loadRuntime<{
    openModal: (view: unknown, tag: string) => void;
    pollModal: (view: unknown) => void;
  }>("ui/chest.js", ["openModal", "pollModal"], { key: () => "", ItemStack, modalStart, bookModals: createBookModals() });
  const container = mockContainer(500);
  const marker = "page:sample|detail:sample|panel:01|";
  container.setItem(0, Object.assign(new ItemStack("tzgq:quest_book_button", 1), { nameTag: marker }));
  const view = { container, player: { getComponent: () => undefined } };
  runtime.openModal(view, NO_TEAM_MODAL);
  expect(container.getItem(0)?.nameTag).toBe(marker + NO_TEAM_MODAL);
  const close = modalStart + MODAL_ROWS;
  expect(container.getItem(close)?.amount).toBe(2);
  container.setItem(close);
  runtime.pollModal(view);
  expect(container.getItem(0)?.nameTag).toBe(marker);
  expect(container.getItem(close)).toBeUndefined();
});
