import { expect, it } from "vitest";
import { bountySource } from "../../src/export/bountyUi";
import { bountyBoardSchema } from "../../src/schema/quest";

it("exports a bounty's prerequisite, but keeps the editor's pool names out of the pack", () => {
  const board = bountyBoardSchema.parse({
    titleKey: "tzgq.bounty.board", icon: "book",
    pools: [{ id: "snow", name: "雪原委托", weight: 1, bounties: [{
      id: "wood", titleKey: "tzgq.bounty.wood.title", descriptionKey: "tzgq.bounty.wood.description", icon: "book", weight: 1,
      requires: { questId: "intro" }, conditions: [{ id: "check", type: "checkmark" }], rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }],
    }] }],
  });
  const source = bountySource([board], 0, id => id);
  expect(source).toContain('"requires":{"questId":"intro"}');
  expect(source).toContain('"id":"snow"');
  expect(source).not.toContain("雪原委托");
});
