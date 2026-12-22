import { expect, it } from "vitest";
import { bountyBoardSchema, type LeafReward, type Reward } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { minimal, withLang } from "../helpers";

function bundle(): Extract<LeafReward, { type: "bundle" }> {
  return {
    type: "bundle", textKey: "tzgq.campaign.trail.kit",
    items: [{ itemId: "minecraft:stone", count: 3 }, { itemId: "minecraft:stick", count: "2-5" }],
  };
}

function fixture(reward: Reward) {
  const config = minimal();
  config.campaigns[0].quests[0].rewards = [reward];
  const ctx = withLang(config);
  ctx.lang.zh_CN[bundle().textKey] = "Starter";
  return { config, ctx };
}

it("identifies invalid nested item fields and a missing name without requiring a second translation", () => {
  const kit = bundle();
  const { config, ctx } = fixture({ type: "random", id: "r", pool: [{ reward: kit, weight: 1 }] });
  expect(validate(config, ctx).filter(issue => issue.severity === "error")).toEqual([]);
  kit.items[1] = { itemId: "", count: "5-2" };
  ctx.lang.zh_CN[kit.textKey] = "   ";
  const fields = validate(config, ctx).filter(issue => issue.severity === "error").map(issue => issue.loc?.field);
  expect(fields.sort()).toEqual(["rewards.0.pool.0.reward.items.1.count", "rewards.0.pool.0.reward.items.1.itemId",
    "rewards.0.pool.0.reward.textKey"]);
});

it("rejects invalid bundle sizes and invalid name keys in a choice", () => {
  const kit = bundle();
  const { config, ctx } = fixture({ type: "choice", id: "r", options: [kit, { type: "xp", unit: "points", amount: 1 }] });
  kit.textKey = "";
  for (const size of [1, 9]) {
    kit.items = Array.from({ length: size }, (_, i) => ({ itemId: "test:item_" + i, count: 1 }));
    const codes = validate(config, ctx).filter(issue => issue.severity === "error").map(issue => issue.code);
    expect(codes).toEqual(expect.arrayContaining(["reward.bundle.size", "reward.bundle.name"]));
  }
});

it("warns about duplicate rows and identical choice grants in quests and bounties", () => {
  const kit = bundle();
  kit.items.push({ ...kit.items[0], count: 1 });
  const other = bundle();
  const { config, ctx } = fixture({ type: "choice", id: "r", options: [kit, other, { ...other, icon: "book" }] });
  const { titleKey, descriptionKey, rewards, conditions } = config.campaigns[0].quests[0];
  config.bounties = [bountyBoardSchema.parse({
    titleKey, icon: "book", slots: 1, maxActive: 1, pools: [{ id: "pool", weight: 1, bounties: [
      { id: "hunt", titleKey, descriptionKey, icon: "book", weight: 1, rewards, conditions },
    ] }],
  })];
  const issues = validate(config, ctx);
  expect(issues.filter(issue => issue.severity === "error")).toEqual([]);
  for (const prefix of ["", "bounty."]) {
    const warnings = issues.filter(issue => issue.severity === "warning" && issue.code.startsWith(prefix + "reward.bundle."));
    expect(warnings.map(issue => issue.loc?.field)).toEqual(["rewards.0.options.0.items.2.itemId", "rewards.0.options.2.items"]);
  }
});
