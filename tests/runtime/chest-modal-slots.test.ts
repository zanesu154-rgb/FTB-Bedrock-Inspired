import { expect, it, vi } from "vitest";
import { PIN_START, MODAL_ROWS, NO_TEAM_MODAL } from "../../src/export/contract";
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
  const view = { container, campaign: { id: "campaign" }, player: { getComponent: () => undefined } };
  runtime.openModal(view, NO_TEAM_MODAL);
  expect(container.getItem(0)?.nameTag).toBe(marker + NO_TEAM_MODAL + "|overlay|");
  const close = modalStart + MODAL_ROWS;
  expect(container.getItem(close)?.amount).toBe(2);
  container.setItem(close);
  runtime.pollModal(view);
  expect(container.getItem(0)?.nameTag).toBe(marker);
  expect(container.getItem(close)).toBeUndefined();
});

it("requires confirmation before claiming available rewards in the current chapter", () => {
  const modalStart = 90;
  const reward = { id: "xp" };
  const quest = { id: "ready", chapterId: "chapter", rewards: [reward, { id: "already_claimed" }] };
  const record = { complete: true, rewards: { already_claimed: { state: "claimed" } } };
  const claim = vi.fn(() => "success");
  const sendMessage = vi.fn();
  const scope = { id: "solo", revision: 0 };
  const runtime = loadRuntime<{
    activate: (view: unknown, action: { kind: string }) => void;
    pollModal: (view: unknown) => void;
  }>("ui/chest.js", ["activate", "pollModal"], {
    key: () => "", read: () => ({}), write: vi.fn(), ItemStack, modalStart, bookModals: createBookModals(),
    dependencyState: vi.fn(), scopeFor: () => scope, recordFor: () => record, claim, ui: (id: string) => id,
    inspect: vi.fn(), layouts: { campaign: { chapter: { page: {} } } }, chestSlots: () => [{ text: "page:sample" }],
  });
  const container = mockContainer(500);
  const player = { sendMessage, getComponent: () => undefined };
  const view = {
    container, player, scope, campaign: { id: "campaign", quests: [quest], questsById: new Map([[quest.id, quest]]) }, chapter: { id: "chapter" }, page: { id: "page" }, slots: [],
  };
  runtime.activate(view, { kind: "claim_all" });
  expect(container.getItem(0)?.nameTag).toBe("|modal:claim_all||overlay|");
  expect(claim).not.toHaveBeenCalled();
  container.setItem(modalStart + MODAL_ROWS + 1);
  runtime.pollModal(view);
  expect(claim).not.toHaveBeenCalled();
  runtime.activate(view, { kind: "claim_all" });
  container.setItem(modalStart + MODAL_ROWS);
  runtime.pollModal(view);
  expect(claim).toHaveBeenCalledExactlyOnceWith(player, view.campaign, scope, quest, reward, expect.any(Object));
  expect(sendMessage).not.toHaveBeenCalledWith("success");
  expect(container.getItem(0)?.nameTag).toBe("page:sample");
});

it("binds personal pins in order above the chapter list and clears their slots on close", () => {
  const tag = "|modal:list:series:chapter|";
  const modalStart = 90;
  const runtime = loadRuntime<{
    openModal(view: unknown, tag: string, origin: undefined, snapshot: unknown): void;
    pollModal(view: unknown): void;
    closeModal(view: unknown): void;
  }>("ui/chest.js", ["openModal", "pollModal", "closeModal"], {
    key: () => "", ItemStack, modalStart, bookModals: [{ tag, rows: [], footer: [] }],
    pinnedQuests: () => [{ quest: { id: "b" }, progress: "2/3" }, { quest: { id: "a" }, progress: "4/7" }],
  });
  const container = mockContainer(500);
  const view = { container, campaign: { id: "series" }, slots: [], modal: undefined };
  runtime.openModal(view, tag, undefined, {});
  runtime.pollModal(view);
  expect(container.getItem(0)?.nameTag).toBe("|modal:pinlist:series:chapter||pinned:series||overlay|");
  const first = modalStart + PIN_START;
  expect(container.getItem(first)).toMatchObject({ nameTag: "|pin:b|§r2/3", amount: 2 });
  expect(container.getItem(first + 1)).toMatchObject({ nameTag: "|pin:a|§r4/7", amount: 2 });
  expect(container.getItem(first + 2)).toMatchObject({ nameTag: "|hidden|", amount: 1 });
  runtime.closeModal(view);
  for (let i = 0; i < 3; i++) expect(container.getItem(first + i)).toBeUndefined();
});

it("keeps a locked bounty board greyed out after it is pressed", () => {
  const modalStart = 90;
  const tag = "|modal:campaign|";
  const runtime = loadRuntime<Record<"openModal" | "pollModal", (view: unknown, tag?: string) => void>>("ui/chest.js", ["openModal", "pollModal"], {
    key: () => "", ItemStack, modalStart, bookModals: [{ tag, rows: [{ action: { kind: "modal_bounty", id: "board" } }], footer: [] }],
    bountyDefinitions: [{ id: "board" }], bountyAvailable: () => false,
  });
  const container = mockContainer(500);
  const view = { container, campaign: { id: "campaign" }, player: { getComponent: () => undefined }, bounty: undefined };
  runtime.openModal(view, tag);
  expect(container.getItem(modalStart)?.nameTag).toBe("|unavailable|");
  container.setItem(modalStart);
  runtime.pollModal(view);
  expect(container.getItem(modalStart)?.nameTag).toBe("|unavailable|");
  expect(view.bounty).toBeUndefined();
});
