import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

class Stack extends ItemStack {
  constructor(typeId: string, amount = 1) {
    if (typeId.startsWith("gone:")) throw Error("unknown item");
    super(typeId, amount);
  }
}
const runtime = () => loadRuntime<Record<string, (...args: any[]) => any>>("ui/chest.js", ["placeBlocks", "syncSlot", "closeModal"], {
  ItemStack: Stack, campaigns: new Map(), bountyDefinitions: [], key: () => "", blockSlot: 2,
  blocks: { "main/a": ["minecraft:stone", "gone:pipe"], "main/b": ["minecraft:glass"] },
});

it("fills the slots of the open quest, and empties them for the next", () => {
  const { placeBlocks, syncSlot } = runtime(), container = mockContainer(10), set = vi.spyOn(container, "setItem");
  const show = (id: string) => {
    const detail = { slots: Array(5).fill(undefined) };
    placeBlocks(detail, id);
    detail.slots.forEach((entry, i) => syncSlot(container, 3 + i, entry));
    return [5, 6, 7].map(i => container.getItem(i)?.typeId);
  };
  // A block whose add-on is not there shows as a barrier.
  expect(show("main/a")).toEqual(["minecraft:stone", "minecraft:barrier", undefined]);
  set.mockClear();
  show("main/a");
  expect(set.mock.calls.filter(([, item]) => item)).toEqual([]);
  expect(show("main/b")).toEqual(["minecraft:glass", undefined, undefined]);
  expect(show("main/none")).toEqual([undefined, undefined, undefined]);
});
