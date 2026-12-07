import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime } from "./chest-harness";

function setup(grantStarterBook = true, full = false) {
  const listeners: Record<string, (...args: any[]) => void> = {};
  const signal = (name: string) => ({ subscribe: (callback: (...args: any[]) => void) => { listeners[name] = callback; } });
  const addItem = vi.fn((item: ItemStack) => full ? item : undefined);
  const spawnItem = vi.fn();
  const properties = new Map<string, boolean>();
  const player = {
    isValid: true, typeId: "minecraft:player", location: { x: 1, y: 2, z: 3 },
    dimension: { spawnItem },
    getComponent: () => ({ container: { addItem } }),
    getDynamicProperty: (key: string) => properties.get(key),
    setDynamicProperty: (key: string, value: boolean) => properties.set(key, value),
  };
  loadRuntime("main.js", [], {
    ItemStack, buildId: "test", grantStarterBook, campaigns: new Map(), trackQuestBooks: vi.fn(),
    system: { beforeEvents: { startup: signal("startup") } },
    world: { afterEvents: Object.fromEntries(["playerSpawn", "playerLeave", "entityDie", "playerDimensionChange"].map(name => [name, signal(name)])) },
  });
  return { addItem, spawnItem, player, spawn: (initialSpawn: boolean) => listeners.playerSpawn({ player, initialSpawn }) };
}

it("gives one book across two initial spawns and skips respawn", () => {
  const { addItem, spawn } = setup();
  spawn(false);
  expect(addItem).not.toHaveBeenCalled();
  spawn(true);
  spawn(true);
  expect(addItem).toHaveBeenCalledOnce();
  expect(addItem.mock.calls[0][0].typeId).toBe("tzgq:quest_book");
});

it("drops a book at a full player's feet only once", () => {
  const { spawnItem, player, spawn } = setup(true, true);
  spawn(true);
  spawn(true);
  expect(spawnItem).toHaveBeenCalledOnce();
  expect(spawnItem).toHaveBeenCalledWith(expect.objectContaining({ typeId: "tzgq:quest_book" }), player.location);
});

it("skips placing a book when the export setting is off", () => {
  const { spawnItem, addItem, spawn } = setup(false);
  spawn(true);
  expect(addItem).not.toHaveBeenCalled();
  expect(spawnItem).not.toHaveBeenCalled();
});
