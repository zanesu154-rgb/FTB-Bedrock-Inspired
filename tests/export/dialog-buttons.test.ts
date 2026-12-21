import { expect, it } from "vitest";
import { detailConfirmation, detailRewardDialogs, dialogButtonLayout } from "../../src/export/detailUi";
import type { UiControl } from "../../src/export/jsonUi";
import { minimal } from "../helpers";

function child(control: UiControl, name: string) {
  const found = control.controls?.find(group => group[name])?.[name];
  if (!found) throw Error("Missing control " + name);
  return found;
}

const previous = {
  pair: [{ x: 12, width: 84 }, { x: 113, width: 84 }],
  single: { x: 62, width: 84 },
  confirm: [{ x: 12, width: 85 }, { x: 110, width: 85 }],
  choice: { x: 62, width: 86 },
};

it("lays graph dialog buttons out from the 210-wide dialog and stays within 1 of the previous coordinates where the formula allows", () => {
  expect(dialogButtonLayout(210, 2)).toEqual({ width: 84, xs: [12, 113] });
  expect(dialogButtonLayout(210, 1)).toEqual({ width: 84, xs: [62] });
  expect(dialogButtonLayout(192, 2)).toEqual({ width: 85, xs: [8, 99] });
  expect(dialogButtonLayout(192, 1)).toEqual({ width: 84, xs: [54] });
  expect(Math.abs(62 - previous.single.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(63 - previous.single.x)).toBeLessThanOrEqual(1);

  const quest = minimal().campaigns[0].quests[0];
  quest.rewards = [
    { id: "pick", type: "choice", options: [
      { type: "item", itemId: "minecraft:apple", count: 1 },
      { type: "item", itemId: "minecraft:carrot", count: 1 },
    ] },
    { id: "roll", type: "random", pool: [{ weight: 1, reward: { type: "item", itemId: "minecraft:torch", count: 1 } }] },
  ];
  const dialogs = detailRewardDialogs(quest, "tzgq.detail.q", 10, undefined, undefined, "prototype", { minX: 0, maxX: 400, minY: 0, maxY: 240 });
  const lottery = child(child(dialogs[1].lottery_dialog_1, "dialog"), "can_spin");
  const spin = child(lottery, "spin");
  const back = child(lottery, "back");
  expect(spin.offset?.[0]).toBe(12);
  expect(spin.size?.[0]).toBe(84);
  expect(back.offset?.[0]).toBe(113);
  expect(Number(back.offset![0]) + Number(back.size![0])).toBeLessThanOrEqual(210);
  const ok = child(child(child(dialogs[1].lottery_dialog_1, "dialog"), "finished"), "ok");
  expect(ok.offset?.[0]).toBe(62);
  expect(Math.abs(Number(ok.offset![0]) - previous.single.x)).toBeLessThanOrEqual(1);

  const choice = child(dialogs[0].choice_dialog_0, "dialog");
  expect(child(choice, "cancel").offset?.[0]).toBe(previous.choice.x);
  expect(child(choice, "cancel").size?.[0]).toBe(previous.choice.width);

  const confirm = child(detailConfirmation(10, "prototype"), "dialog");
  expect(child(confirm, "accept").offset?.[0]).toBe(previous.confirm[0].x);
  expect(child(confirm, "cancel").offset?.[0]).toBe(previous.confirm[1].x);
  expect(child(confirm, "accept").size?.[0]).toBe(previous.confirm[0].width);
});

it("keeps journal dialog buttons inside the 192-wide paper dialog", () => {
  const quest = minimal().campaigns[0].quests[0];
  quest.rewards = [
    { id: "roll", type: "random", pool: [{ weight: 1, reward: { type: "item", itemId: "minecraft:torch", count: 1 } }] },
  ];
  const dialogs = detailRewardDialogs(quest, "tzgq.detail.q", 10, undefined, undefined, "journal", { minX: 0, maxX: 400, minY: 0, maxY: 240 });
  const dialog = child(dialogs[0].lottery_dialog_0, "dialog");
  const spin = child(child(dialog, "can_spin"), "spin");
  const back = child(child(dialog, "can_spin"), "back");
  expect(dialog.size?.[0]).toBe(192);
  expect(spin.offset?.[0]).toBe(8);
  expect(spin.size?.[0]).toBe(85);
  expect(back.offset?.[0]).toBe(99);
  expect(Number(back.offset![0]) + Number(back.size![0])).toBe(184);
  expect(child(child(dialog, "finished"), "ok").offset?.[0]).toBe(54);
});
