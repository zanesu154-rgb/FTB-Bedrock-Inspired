import { expect, it } from "vitest";
import { claimIndex, DETAIL_LIMIT, DETAIL_ROW, DETAIL_SLOTS, DETAIL_WIDE_SLOTS, ENTRY_SLOTS, entryPosition, entrySlot } from "../../src/export/detailUi";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { bountyBoardSchema, type Quest } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { errorCodes, loadPublicFrame, loadTemplate, minimal, node, withLang } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "../runtime/chest-harness";

const checks = (count: number): Quest["conditions"] => Array.from({ length: count }, (_, i) => ({ id: "c" + i, type: "checkmark" }));
const apples = (count: number): Quest["rewards"] => Array.from({ length: count }, (_, i) => ({ id: "r" + i, type: "item", itemId: "minecraft:apple", count: i + 1 }));
const { detailSlots } = loadRuntime<{ detailSlots: any }>("ui/chestDetail.js", ["detailSlots"], {});

it("gives every entry a slot of its own and leaves the first six where they were", () => {
  const all = (Object.keys(ENTRY_SLOTS) as (keyof typeof ENTRY_SLOTS)[]).flatMap(kind => Array.from({ length: DETAIL_LIMIT }, (_, i) => entrySlot(kind, i)));
  expect(new Set(all).size).toBe(60);
  expect(Math.max(...all)).toBe(DETAIL_WIDE_SLOTS - 1);
  expect([0, 5].map(i => entrySlot("claim", i))).toEqual([23, 28]);
  expect([23, 28, entrySlot("claim", 6), entrySlot("claim", 11), 5, 38].map(claimIndex)).toEqual([0, 5, 6, 11, -1, -1]);
});

it("keeps one row up to six and centres the rest below, above the description line", () => {
  expect(entryPosition(91, 0, 1)).toEqual({ x: 81, y: 65 });
  expect(entryPosition(91, 5, 6)).toEqual({ x: 141, y: 65 });
  expect(entryPosition(91, 0, 7)).toEqual({ x: 21, y: 57 });
  expect(entryPosition(91, 6, 7)).toEqual({ x: 81, y: 80 });
  expect(entryPosition(91, 11, 12)).toEqual({ x: 141, y: 80 });
});

it("puts the seventh and twelfth submit and claim on the right entry", () => {
  const quest = { id: "q", conditions: checks(12), rewards: apples(12) };
  const open = detailSlots(quest, { complete: false, revision: 0, conditions: {}, rewards: {} }, "active");
  expect(open).toHaveLength(DETAIL_WIDE_SLOTS);
  for (const i of [0, 6, 11]) {
    expect(open[entrySlot("submit", i)].action).toMatchObject({ kind: "checkmark", entry: quest.conditions[i] });
    expect(open[entrySlot("condition", i)].text).toBe("|ready|");
    expect(open[entrySlot("progress", i)].text).toBe("0/1");
  }
  const done = detailSlots(quest, { complete: true, revision: 1, conditions: {}, rewards: { r11: { state: "claimed" } } }, "claimable");
  expect(done[entrySlot("claim", 6)].action).toMatchObject({ kind: "claim", entry: quest.rewards[6] });
  expect(done[entrySlot("claim", 11)]).toBeUndefined();
  expect(done[entrySlot("reward", 11)].text).toBe("|claimed|");
  // Navigation, pin and choice slots stay clear of the extra ones.
  expect(detailSlots({ ...quest, conditions: checks(6), rewards: apples(6) }, { complete: false, conditions: {}, rewards: {} }, "active")).toHaveLength(DETAIL_SLOTS);
});

it("clears the extra slots when a short quest follows a long one", () => {
  const { fillDetail, syncSlot } = loadRuntime<any>("ui/chest.js", ["fillDetail", "syncSlot"], { key: () => "", ItemStack, modalStart: 10 + DETAIL_WIDE_SLOTS });
  const container = mockContainer(120);
  container.setItem(10 + 50, new ItemStack("tzgq:button", 2));
  const detail = { start: 10, slots: Array.from({ length: DETAIL_SLOTS }, () => undefined) };
  fillDetail(detail);
  detail.slots.forEach((entry, i) => syncSlot(container, 10 + i, entry));
  expect(detail.slots).toHaveLength(DETAIL_WIDE_SLOTS);
  expect(container.getItem(60)).toBeUndefined();
});

it.each(["btb", "adrift", "journal"] as const)("exports twelve and twelve in %s, with a bounty of seven", async id => {
  const config = minimal();
  config.campaigns[0].quests.push(node("long", { x: 100, y: 40, conditions: checks(12), rewards: apples(12) }));
  config.bounties = [bountyBoardSchema.parse({ titleKey: "bounty.board", icon: "book", slots: 1, pools: [{ id: "pool", weight: 1, bounties: [{
    id: "hunt", titleKey: "bounty.hunt", descriptionKey: "bounty.description", icon: "book", weight: 1, conditions: checks(7), rewards: apples(7) }] }] })];
  const { lang } = withLang(config);
  for (const locale of ["zh_CN", "en_US"] as const) Object.assign(lang[locale], { "bounty.board": "Board", "bounty.hunt": "Hunt", "bounty.description": "Hunt" });
  const { files, chestUi } = await buildPackFiles({ config, lang, skin: skinView(id), identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const layout = new TextDecoder().decode(files.get("Quests_BP/scripts/generated/layout.js"));
  expect(layout).toContain('\\"detailSlots\\":69');
  const names = new Set<string>();
  const visit = (control: UiControl) => { for (const group of control.controls ?? []) for (const [name, child] of Object.entries(group)) { names.add(name.split("@")[0]); visit(child); } };
  for (const value of Object.values(chestUi as unknown as Record<string, UiControl>)) if (value && typeof value === "object") visit(value);
  expect(names).toContain("reward_target_11");
  expect(names).toContain(id === "journal" ? "condition_11" : "condition_target_11");
});

it("limits quests and bounties to twelve, and explains the extra slots when a page is full", () => {
  const config = minimal();
  config.campaigns[0].quests[0].rewards = apples(12);
  expect(errorCodes(config, withLang(config))).not.toContain("detail.limit");
  config.campaigns[0].quests[0].rewards = apples(13);
  expect(errorCodes(config, withLang(config))).toContain("detail.limit");
  config.campaigns[0].quests[0].rewards = apples(DETAIL_ROW + 1);
  config.campaigns[0].chapters[0].pages[0].height = 20000;
  for (let i = 0; i < 430; i++) config.campaigns[0].quests.push(node("n" + i, { x: 40, y: 80 + i * 40 }));
  const found = validate(config, withLang(config)).find(issue => issue.code === "budget.slots");
  expect(found?.message).toContain("6");
  config.campaigns[0].quests[0].rewards = [];
  expect(errorCodes(config, withLang(config))).not.toContain("budget.slots");
});
