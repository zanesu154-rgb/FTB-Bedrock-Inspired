import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";
import { QUEST_STATES } from "../../src/export/contract";
import { modalStatusSlot, nodeStatusSlot } from "../../src/export/statusBadge";

it("shares the status slot protocol with the preview without allocating extra slots", () => {
  const runtime = loadRuntime<{
    modalStatusSlot: typeof modalStatusSlot;
    nodeStatusSlot: typeof nodeStatusSlot;
  }>("ui/chestSlots.js", ["modalStatusSlot", "nodeStatusSlot"], {});
  for (const state of QUEST_STATES) {
    expect(runtime.nodeStatusSlot("diamond", state)).toBe(nodeStatusSlot("diamond", state));
    expect(runtime.modalStatusSlot(state, false)).toBe(modalStatusSlot(state, false));
    expect(runtime.modalStatusSlot(state, true)).toBe(modalStatusSlot(state, true));
  }
  expect(runtime.modalStatusSlot("active", false)).toBe("a|active|");
  expect(runtime.modalStatusSlot("active", true)).toBe("n|active|");
  expect(runtime.modalStatusSlot("claimable", true)).toBe("q|claimable|");
  expect(runtime.nodeStatusSlot("diamond", "complete", "cooldown"))
    .toBe(nodeStatusSlot("diamond", "complete", "cooldown"));
  expect(runtime.nodeStatusSlot("circle", "active", "ready"))
    .toBe(nodeStatusSlot("circle", "active", "ready"));
});

it("uses disposable graph markers and keeps amount two for action slots", () => {
  const button = "tzgq:quest_book_button";
  const marker = { text: "page:test" };
  const action = { action: { kind: "quest" } };
  const line = { text: "textures/tzgq/edge_test_active" };
  let slots = [marker, action, line];
  const graph = mockContainer(10);
  const container = { ...graph, setItem: vi.fn(graph.setItem) };
  const playerBag = mockContainer(10);
  const cursor = { item: new ItemStack(button, 1), clear: vi.fn() };
  const player = {
    getComponent: (name: string) => name === "minecraft:inventory" ? { container: playerBag } : cursor,
  };
  const view = {
    player, campaign: { id: "campaign" }, chapter: { id: "chapter" }, page: { id: "page" }, container, slots: [],
  };
  const runtime = loadRuntime<{
    populate: (view: unknown) => void;
    refreshGraph: (view: unknown) => void;
    clearButtons: (player: unknown) => void;
  }>("ui/chest.js", ["populate", "refreshGraph", "clearButtons"], {
    key: () => "preference", read: () => ({}), write: vi.fn(), inspect: vi.fn(),
    layouts: { campaign: { chapter: { page: {} } } },
    ItemStack, chestSlots: () => slots, stateFor: vi.fn(), dependencyState: vi.fn(),
  });

  container.setItem(2, Object.assign(new ItemStack("minecraft:stone", 1), { nameTag: line.text }));
  runtime.populate(view);
  expect(container.getItem(0)).toEqual(Object.assign(new ItemStack(button, 1), { nameTag: marker.text }));
  expect(container.getItem(1)).toEqual(new ItemStack(button, 2));
  expect(container.getItem(2)).toEqual(Object.assign(new ItemStack(button, 1), { nameTag: line.text }));

  container.setItem.mockClear();
  runtime.refreshGraph(view);
  expect(container.setItem).not.toHaveBeenCalled();
  slots = [marker, action];
  runtime.refreshGraph(view);
  expect(container.setItem.mock.calls).toEqual([[2, undefined]]);

  playerBag.setItem(0, container.getItem(0));
  playerBag.setItem(1, container.getItem(1));
  playerBag.setItem(2, new ItemStack("minecraft:stone", 1));
  runtime.clearButtons(player);
  expect(cursor.clear).toHaveBeenCalledOnce();
  expect([playerBag.getItem(0), playerBag.getItem(1), playerBag.getItem(2)])
    .toEqual([undefined, undefined, new ItemStack("minecraft:stone", 1)]);
});
