import { expect, it, vi } from "vitest";
import { createBookModals } from "../../src/export/bookModals";
import { NO_TEAM_MODAL } from "../../src/export/contract";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

it("opens a no-team explanation inside the container for an unaffiliated player", () => {
  const callbacks: Record<string, (...args: any[]) => void> = {};
  const signal = (name: string) => ({ subscribe: (callback: (...args: any[]) => void) => { callbacks[name] = callback; } });
  const container = { ...mockContainer(500), clearAll: vi.fn() };
  const bag = { ...mockContainer(36), emptySlotsCount: 35 };
  bag.setItem(0, new ItemStack("tzgq:quest_book", 1));
  const location = { x: 0, y: 0, z: 0 };
  const entity = {
    id: "chest", typeId: "tzgq:quest_book_view", isValid: true, location,
    dimension: { id: "overworld" }, getComponent: () => ({ container }), remove: vi.fn(),
  };
  const player = {
    id: "player", typeId: "minecraft:player", isValid: true, isSneaking: false, selectedSlotIndex: 0,
    getComponent: () => ({ container: bag }),
    getHeadLocation: () => location, getViewDirection: () => ({ x: 0, y: 0, z: 1 }),
    dimension: { id: "overworld", isChunkLoaded: () => true, spawnEntity: () => entity },
  };
  let tick = () => {};
  const runtime = loadRuntime<{ trackQuestBooks: () => void }>("ui/chest.js", ["trackQuestBooks"], {
    ItemStack, key: () => "", read: () => ({}), campaigns: new Map(), protectChestTitle: vi.fn(), chestTitle: "quest",
    modalStart: 50, bookModals: createBookModals(),
    system: { runInterval: (callback: () => void) => { tick = callback; }, run: (callback: () => void) => callback() },
    world: { getAllPlayers: () => [player], beforeEvents: { playerInteractWithEntity: signal("interact") },
      afterEvents: Object.fromEntries(["playerLeave", "playerDimensionChange", "entityLoad"].map(name => [name, signal(name)])) },
  });
  runtime.trackQuestBooks();
  tick();
  const event = { player, target: entity, cancel: false };
  callbacks.interact(event);
  expect(event.cancel).toBe(false);
  expect(container.getItem(0)?.nameTag).toBe(NO_TEAM_MODAL);
  expect(container.getItem(58)?.amount).toBe(2);
});
