import { expect, it, vi } from "vitest";
import { createBookModals } from "../../src/export/bookModals";
import { NO_TEAM_MODAL } from "../../src/export/contract";
import { nodeStatusSlot } from "../../src/export/statusBadge";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

function setup(events: "none" | "openOnly" | "both", deferInteraction = false, { sneaking = false, ...extra }: Record<string, any> = {}) {
  const callbacks: Record<string, (...args: any[]) => void> = {};
  const signal = (name: string) => ({ subscribe: (callback: (...args: any[]) => void) => { callbacks[name] = callback; } });
  const slots = mockContainer(500);
  const container = { ...slots, clearAll: vi.fn(() => { for (let slot = 0; slot < 500; slot++) slots.setItem(slot); }) };
  const bag = {
    ...mockContainer(36),
    get emptySlotsCount(): number {
      return Array.from({ length: this.size }, (_, i) => this.getItem(i)).filter(item => !item).length;
    },
  };
  bag.setItem(0, new ItemStack("tzgq:quest_book", 1));
  const location = { x: 0, y: 0, z: 0 };
  const entity = {
    id: "chest", typeId: "tzgq:quest_book_view", isValid: true, location,
    dimension: { id: "overworld" }, getComponent: () => ({ container }), remove: vi.fn(), teleport: vi.fn(),
  };
  const cursor = { item: new ItemStack("tzgq:quest_book_button", 2), clear: vi.fn() };
  const player = {
    id: "player", typeId: "minecraft:player", isValid: true, isSneaking: sneaking, selectedSlotIndex: 0,
    sendMessage: vi.fn(),
    getComponent: (id: string) => id === "minecraft:cursor_inventory" ? cursor : { container: bag },
    getHeadLocation: () => location, getViewDirection: () => ({ x: 0, y: 0, z: 1 }),
    dimension: { id: "overworld", isChunkLoaded: () => true, spawnEntity: () => entity },
  };
  let tick = () => {};
  const scheduled: (() => void)[] = [];
  const runtime = loadRuntime<{ trackQuestBooks: () => void; views: Map<string, { open: boolean; modal?: unknown }> }>("ui/chest.js", ["trackQuestBooks", "views"], {
    ItemStack, key: () => "", read: () => ({}), campaigns: new Map(), protectChestTitle: vi.fn(), chestTitle: "quest",
    scopeFor: () => ({ id: player.id }), ui: (id: string) => id,
    modalStart: 50, bookModals: createBookModals(),
    system: { runInterval: (callback: () => void) => { tick = callback; }, run: (callback: () => void) => { if (deferInteraction) scheduled.push(callback); else callback(); } },
    world: { getAllPlayers: () => [player], beforeEvents: { playerInteractWithEntity: signal("interact") },
      afterEvents: Object.fromEntries(["playerLeave", "playerDimensionChange", "entityLoad",
        ...(events === "none" ? [] : ["entityContainerOpened"]), ...(events === "both" ? ["entityContainerClosed"] : [])].map(name => [name, signal(name)])) },
    ...extra,
  });
  runtime.trackQuestBooks();
  tick();
  const event = { player, target: entity, cancel: false };
  callbacks.interact(event);
  return { callbacks, runtime, event, container, player, entity, cursor, bag, scheduled, tick };
}

it.each(["none", "openOnly"] as const)("opens the no-team overlay through interaction with %s container events", events => {
  const { runtime, event, container, player } = setup(events);
  expect(event.cancel).toBe(false);
  expect(runtime.views.get(player.id)?.open).toBe(true);
  expect(container.getItem(0)?.nameTag).toBe(NO_TEAM_MODAL + "|overlay|");
  expect(container.getItem(58)?.amount).toBe(2);
});

it("does not reset twice if native open arrives before the interaction fallback, and cleans on close", () => {
  const { callbacks, runtime, event, container, player, entity, cursor, bag, scheduled } = setup("both", true);
  const view = runtime.views.get(player.id)!;
  expect(event.cancel).toBe(false);
  expect(view.open).toBe(false);
  callbacks.entityContainerOpened({ entity, openSource: { entity: player } });
  expect(view.open).toBe(true);
  const openedModal = view.modal;
  scheduled.shift()?.();
  expect(view.modal).toBe(openedModal);
  expect(container.getItem(0)?.nameTag).toBe(NO_TEAM_MODAL + "|overlay|");

  callbacks.entityContainerClosed({ entity: { ...entity, id: "old_chest" }, closeSource: { entity: player } });
  expect(view.open).toBe(true);
  expect(entity.remove).not.toHaveBeenCalled();
  bag.setItem(1, new ItemStack("tzgq:quest_book_button", 1));

  callbacks.entityContainerClosed({ entity, closeSource: { entity: player } });
  expect(view.open).toBe(false);
  expect(view.modal).toBeUndefined();
  expect(container.getItem(58)).toBeUndefined();
  expect(cursor.clear).toHaveBeenCalledOnce();
  expect(bag.getItem(1)).toBeUndefined();
  expect(entity.remove).toHaveBeenCalledOnce();
  expect(runtime.views.has(player.id)).toBe(false);
});

it("processes a button when both native events are exposed but the open event never fires", () => {
  const { runtime, event, container, player, entity, cursor, tick } = setup("both");
  expect(event.cancel).toBe(false);
  expect(runtime.views.get(player.id)?.open).toBe(true);
  container.setItem(58);
  tick();
  expect(cursor.clear).toHaveBeenCalledOnce();
  expect(entity.remove).toHaveBeenCalledOnce();
});

it("closes an open quest book and prompts once when rewards or pickups fill the inventory", () => {
  const { callbacks, runtime, player, entity, bag, tick } = setup("both");
  expect(runtime.views.get(player.id)?.open).toBe(true);
  for (let i = 1; i < bag.size; i++) bag.setItem(i, new ItemStack("minecraft:stone", 64));

  tick();
  expect(entity.remove).toHaveBeenCalledOnce();
  expect(runtime.views.has(player.id)).toBe(false);
  expect(player.sendMessage).toHaveBeenCalledExactlyOnceWith("chest_inventory_full");
  expect(bag.getItem(bag.size - 1)).toMatchObject({ typeId: "minecraft:stone", amount: 64 });

  tick();
  expect(player.sendMessage).toHaveBeenCalledOnce();
  bag.setItem(bag.size - 1);
  callbacks.interact({ player, target: entity, cancel: false });
  expect(runtime.views.get(player.id)?.open).toBe(true);
});

it("continues handling the click when only its temporary button occupies the last slot", () => {
  const { runtime, container, player, entity, bag, tick } = setup("both");
  const view = runtime.views.get(player.id)!;
  const text = nodeStatusSlot("normal", "locked");
  Object.assign(view, {
    modal: undefined,
    campaign: { id: "test", progressMode: "solo" },
    scope: { id: player.id, owner: player, parts: ["solo", "test"] },
    slots: [{ text: "page:test" }, { text, action: { kind: "quest", id: "locked" } }],
  });
  for (let i = 1; i < bag.size - 1; i++) bag.setItem(i, new ItemStack("minecraft:stone", 64));
  bag.setItem(bag.size - 1, new ItemStack("tzgq:quest_book_button", 2));

  tick();
  expect(bag.emptySlotsCount).toBe(1);
  expect(container.getItem(1)).toMatchObject({ nameTag: text, amount: 2 });
  expect(runtime.views.get(player.id)?.open).toBe(true);
  expect(entity.remove).not.toHaveBeenCalled();
  expect(player.sendMessage).not.toHaveBeenCalled();
});

it("restores a consumed graph marker before dispatch, even when the action cannot open a quest", () => {
  const { runtime, container, player, cursor, tick } = setup("both");
  const view = runtime.views.get(player.id)!;
  const text = nodeStatusSlot("normal", "locked");
  Object.assign(view, {
    modal: undefined,
    campaign: { id: "test", progressMode: "solo" },
    scope: { id: player.id, owner: player, parts: ["solo", "test"] },
    slots: [{ text: "page:test" }, { text, action: { kind: "quest", id: "locked" } }],
  });

  tick();
  expect(container.getItem(1)).toMatchObject({ typeId: "tzgq:quest_book_button", amount: 2, nameTag: text });
  expect(runtime.views.has(player.id)).toBe(true);
  tick();
  expect(cursor.clear).toHaveBeenCalledOnce();
});

it("searches instead of opening the book while sneaking, even with a full inventory", () => {
  const useWhileSneaking = vi.fn();
  const { runtime, event, player, bag, callbacks, entity } = setup("both", false, { sneaking: true, useWhileSneaking });
  expect(event.cancel).toBe(true);
  expect(useWhileSneaking).toHaveBeenCalledExactlyOnceWith(player);
  expect(runtime.views.get(player.id)?.open).toBe(false);
  for (let i = 1; i < bag.size; i++) bag.setItem(i, new ItemStack("minecraft:stone", 64));
  callbacks.interact({ player, target: entity, cancel: false });
  expect(useWhileSneaking).toHaveBeenCalledTimes(2);
  expect(player.sendMessage).not.toHaveBeenCalled();
});

it("lets a sneaking player open the book for a chosen quest, and waits for the game to really open it", () => {
  const useWhileSneaking = vi.fn();
  const aim = { campaign: "book", quest: "a" };
  const { runtime, event, player, callbacks, entity } = setup("both", false, { sneaking: true, useWhileSneaking, aimedQuest: () => aim, takeAimedQuest: () => aim });
  expect(event.cancel).toBe(false);
  expect(useWhileSneaking).toHaveBeenCalledOnce();
  expect(runtime.views.get(player.id)?.open).toBe(false);
  callbacks.entityContainerOpened({ entity, openSource: { entity: player } });
  expect(runtime.views.get(player.id)?.open).toBe(true);
});

it("opens at the QR codes when the edit window asked for them, turns pages and goes back to the book", () => {
  let aim: object | undefined = { codes: true };
  const list = [["book/a", {}]], markBrought = vi.fn();
  const page = loadRuntime<Record<string, unknown>>("edit/codePage.js", ["drawCodes", "newCodes", "pressCodes"], { markBrought, changesToBring: () => list,
    codeDigits: () => ["1", "2"], codeRows: (digits: string) => Array.from({ length: 51 }, (_, row) => `row ${digits} ${row}`) });
  const take = () => { const taken = aim; aim = undefined; return taken; };
  const { container, tick, bag } = setup("both", false, { ...page, mayEdit: () => true, aimedQuest: () => aim, takeAimedQuest: take });
  expect(container.getItem(0)?.nameTag).toBe("|qr_page||code||next||back|");
  expect([container.getItem(10)?.nameTag, container.getItem(60)?.nameTag, container.getItem(61)]).toEqual(["row 1 0", "row 1 50", undefined]);
  // A press on a part that does nothing only comes back.
  container.setItem(12);
  tick();
  expect(container.getItem(12)?.nameTag).toBe("row 1 2");
  expect(markBrought).not.toHaveBeenCalled();
  container.setItem(3);
  bag.setItem(5, new ItemStack("tzgq:quest_book_button", 2));
  tick();
  expect(container.getItem(0)?.nameTag).toBe("|qr_page||code||prev||back|");
  expect([container.getItem(3), container.getItem(10)?.nameTag, bag.getItem(5)]).toEqual([undefined, "row 2 0", undefined]);
  expect(markBrought).toHaveBeenCalledWith(list);
  container.setItem(6);
  tick();
  expect(container.clearAll).toHaveBeenCalled();
  expect(container.getItem(0)?.nameTag).toBe(NO_TEAM_MODAL + "|overlay|");
  // Without the permission the book opens as usual.
  aim = { codes: true };
  expect(setup("both", false, { ...page, aimedQuest: () => aim, takeAimedQuest: take }).container.getItem(0)?.nameTag).toBe(NO_TEAM_MODAL + "|overlay|");
});
