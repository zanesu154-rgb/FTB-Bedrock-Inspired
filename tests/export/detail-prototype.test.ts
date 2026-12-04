import { readFile } from "node:fs/promises";
import { expect, it, vi } from "vitest";

it("restores intercepted graph buttons and returns without rewriting the graph", async () => {
  const source = await readFile(new URL("../../scripts/detail-prototype/runtime.js", import.meta.url), "utf8");
  const { writeDetail, pollDetail, SLOTS, DETAIL_MARKER } = await import(
    /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
  );
  class Stack {
    nameTag?: string;
    constructor(public typeId: string, public amount: number) {}
  }
  const button = "tzgq:quest_book_button";
  const page = new Stack("minecraft:stone", 1);
  page.nameTag = "page:abc";
  const stacks = new Map<number, Stack>([[0, page], [1, new Stack(button, 2)]]);
  const container = {
    getItem: (slot: number) => stacks.get(slot),
    setItem: vi.fn((slot: number, stack?: Stack) => stack ? stacks.set(slot, stack) : stacks.delete(slot)),
  };
  const saved = new Map<string, boolean>();
  const player = {
    getDynamicProperty: (key: string) => saved.get(key),
    setDynamicProperty: (key: string, value: boolean) => saved.set(key, value),
  };
  const view = { container, prototypePage: page, slots: [{}, { action: { kind: "next" } }], player };
  const clear = vi.fn();
  writeDetail(view, Stack, button);
  expect(stacks.get(0)?.nameTag).toBe("page:abc" + DETAIL_MARKER);
  expect(stacks.get(SLOTS.data)?.nameTag).toBe("|progress:3/10|ready|");
  container.setItem.mockClear();
  expect(pollDetail(view, Stack, button, clear)).toBe(true);
  expect(container.setItem).not.toHaveBeenCalled();
  stacks.delete(1);
  pollDetail(view, Stack, button, clear);
  expect(container.setItem.mock.calls.map(([slot]) => slot)).toEqual([1]);
  expect(stacks.get(1)?.amount).toBe(2);
  stacks.delete(SLOTS.claim);
  pollDetail(view, Stack, button, clear);
  expect(stacks.get(SLOTS.data)?.nameTag).toBe("|progress:4/10|claimed|");
  expect(stacks.has(SLOTS.claim)).toBe(false);
  container.setItem.mockClear();
  stacks.delete(SLOTS.back);
  pollDetail(view, Stack, button, clear);
  expect(stacks.get(0)).toBe(page);
  expect([...stacks.keys()]).toEqual([0, 1]);
  expect(container.setItem.mock.calls.some(([slot]) => slot === 1)).toBe(false);
  expect(pollDetail(view, Stack, button, clear)).toBe(false);

  // A newly opened chest has a fresh view but the same player properties.
  writeDetail({ container, prototypePage: page, player }, Stack, button);
  expect(stacks.get(SLOTS.data)?.nameTag).toBe("|progress:4/10|claimed|");
  expect(stacks.has(SLOTS.claim)).toBe(false);
  expect(stacks.get(SLOTS.back)?.amount).toBe(2);
});
