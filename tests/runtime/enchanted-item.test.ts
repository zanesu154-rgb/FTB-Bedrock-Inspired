import { expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";

type Item = { typeId: string; tags?: string[]; slots?: string[]; enchantments?: Record<string, number>; broken?: boolean };
const full = (id: string) => "minecraft:" + id;
const item = (id: string, slots: string[], enchantments?: Record<string, number>, extra: Partial<Item> = {}): Item => ({ typeId: full(id), slots, enchantments, ...extra });
const stack = (entry?: Item) => entry && { typeId: entry.typeId, hasTag: (tag: string) => !!entry.tags?.includes(tag), getComponent: (name: string) => {
  if (name !== "minecraft:enchantable" || !entry.slots) return undefined;
  return { slots: entry.slots, getEnchantments: () => {
    if (entry.broken) throw Error("unreadable");
    return Object.entries(entry.enchantments ?? {}).map(([id, level]) => ({ type: { id }, level }));
  } };
} };

function run(items: Item[], conditions: Record<string, unknown>[], worn: Record<string, Item> = {}) {
  const quest = { id: "q", chapterId: "ch", conditions: conditions.map((condition, i) => ({ id: "c" + i, type: "enchanted_item", target: "any", enchantments: [], count: 1, ...condition })) };
  const done = new Set<string>();
  const getItem = vi.fn((slot: number) => stack(items[slot]));
  const player = { id: "p", isValid: true, getComponent: (name: string) => name === "minecraft:equippable" ? { getEquipment: (slot: string) => stack(worn[slot]) } : undefined };
  let step = () => {};
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const api = loadRuntime<{ startEnchanted: (gate: unknown) => void }>("conditions/enchanted.js", ["startEnchanted"], {
    world: { getAllPlayers: () => [player] }, system: { currentTick: 1, runInterval: (callback: () => void) => { step = callback; } },
    campaigns: new Map([["book", { id: "book", quests: [quest] }]]), activeBountyCampaign: () => undefined, scopeFor: () => ({}),
    inventory: () => ({ size: items.length, getItem }),
    itemMatches: (condition: { itemId: string; ids?: string[]; itemTag?: string }, target: { typeId: string; hasTag: (tag: string) => boolean }) =>
      (condition.ids ?? [condition.itemId]).includes(target.typeId) || !!condition.itemTag && target.hasTag(condition.itemTag),
    createProgressSnapshot: () => ({ record: () => ({}) }), rollRepeatable: vi.fn(), conditionState: (_: unknown, id: string) => ({ done: done.has(id) }),
    completeCondition: (_p: unknown, _c: unknown, _s: unknown, _q: unknown, condition: { id: string }) => done.add(condition.id),
  });
  api.startEnchanted(() => "fresh");
  step();
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
  return { done: [...done], reads: getItem.mock.calls.length };
}
const need = (id: string, level = 1) => ({ id: full(id), level });

it("tells weapons, armor and tools apart, and reads the inventory once", () => {
  const items = [item("iron_sword", ["Sword"], { sharpness: 3 }), item("iron_axe", ["Axe"], { efficiency: 2 }), item("mace", [], { density: 1 }),
    item("shield", ["Shield"], { unbreaking: 1 }), item("diamond_pickaxe", ["Pickaxe"])];
  const { done, reads } = run(items, [{ target: "weapon", count: 3 }, { target: "weapon", count: 4 }, { target: "tool", count: 1 }, { target: "tool", count: 2 }, { target: "armor" }, { target: "any", count: 4 }, { target: "any", count: 5 }]);
  expect(done).toEqual(["c0", "c2", "c5"]);
  expect(reads).toBe(items.length);
});

it("takes a level as the lowest one and never adds items together", () => {
  const items = [item("iron_sword", ["Sword"], { "minecraft:sharpness": 3 }), item("stone_sword", ["Sword"], { "minecraft:knockback": 2 })];
  expect(run(items, [{ enchantments: [need("sharpness", 3)] }, { enchantments: [need("sharpness", 4)] }, { enchantments: [need("sharpness"), need("knockback")] },
    { enchantments: [need("sharpness"), need("knockback")], match: "any", count: 2 }]).done).toEqual(["c0", "c3"]);
});

it("counts worn armor and the offhand", () => {
  const armor = (id: string, slot: string) => item(id, [slot], { protection: 1 });
  const worn = { Head: armor("iron_helmet", "ArmorHead"), Chest: armor("iron_chestplate", "ArmorTorso"), Legs: armor("iron_leggings", "ArmorLegs"), Offhand: item("shield", ["Shield"], { mending: 1 }) };
  expect(run([], [{ target: "armor", count: 3, enchantments: [need("protection")] }, { target: "armor", count: 4 }, { enchantments: [need("mending")] }], worn).done).toEqual(["c0", "c2"]);
});

it("counts a book only when it is asked for, and skips what cannot be read", () => {
  const items = [item("enchanted_book", ["Sword"], { sharpness: 5 }), item("dirt", [], undefined, { slots: undefined }), item("bow", ["Bow"], { power: 1 }, { broken: true })];
  expect(run(items, [{}, { target: "weapon" }, { itemId: full("enchanted_book"), enchantments: [need("sharpness", 5)] }]).done).toEqual(["c2"]);
  const tagged = [item("demo", ["Sword"], { smite: 1 }, { tags: ["demo:blades"] })];
  expect(run(tagged, [{ itemId: "demo:x", itemTag: "demo:blades" }, { itemId: "demo:x" }]).done).toEqual(["c0"]);
});

it("recognizes gear by name, tag or slot, whichever the game gives", () => {
  const sharp = { sharpness: 1 }, guard = { protection: 1 };
  const kinds = (entry: Item) => run([entry], [{ target: "weapon" }, { target: "armor" }, { target: "tool" }]).done;
  // No usable slots, as seen in the game.
  expect(kinds(item("iron_sword", [], sharp))).toEqual(["c0"]);
  expect(kinds(item("diamond_chestplate", [], guard))).toEqual(["c1"]);
  expect(kinds(item("iron_axe", [], sharp))).toEqual(["c0", "c2"]);
  expect(kinds(item("iron_pickaxe", [], sharp))).toEqual(["c2"]);
  expect(kinds(item("elytra", [], guard))).toEqual([]);
  // Add-on items with other names.
  expect(kinds(item("x", [], sharp, { typeId: "demo:katana", tags: ["minecraft:is_sword"] }))).toEqual(["c0"]);
  expect(kinds(item("x", ["armor_torso"], guard, { typeId: "demo:robe" }))).toEqual(["c1"]);
  expect(kinds(item("x", ["MeleeSpear"], sharp, { typeId: "demo:lance" }))).toEqual(["c0"]);
});
