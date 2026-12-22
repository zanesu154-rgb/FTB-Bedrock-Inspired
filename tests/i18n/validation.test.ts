import { expect, it } from "vitest";
import { context } from "../helpers";
import { loadSampleConfig } from "../../src/schema/sample";
import { validate } from "../../src/schema/validate";
import { bountyBoardSchema } from "../../src/schema/quest";

it("localizes validation independently of project text without changing issue locations", () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const quest = campaign.quests[0];
  const ctx = structuredClone(context());
  ctx.lang.en_US[campaign.chapters[0].titleKey] = "An exceptionally long chapter name for testing";
  quest.conditions.push({ type: "kill", id: "kill", entityId: "custom:example", count: 1 });
  quest.rewards.push({ type: "command", id: "message", command: "say hello", textKey: quest.titleKey });
  config.bounties = [bountyBoardSchema.parse({
    titleKey: "test.board", icon: "book", pools: [{ id: "starter", weight: 1, bounties: [{
      id: "offer", titleKey: "test.offer", descriptionKey: "test.description", icon: "book", weight: 1,
      conditions: [{ type: "checkmark", id: "check" }], rewards: [{ type: "xp", unit: "points", amount: 1, id: "xp" }],
    }] }],
  })];
  const zh = validate(config, ctx);
  const en = validate(config, { ...ctx, siteLocale: "en_US" });
  expect(en.map(({ message, ...issue }) => issue)).toEqual(zh.map(({ message, ...issue }) => issue));
  expect(en.map(issue => issue.message).join("\n")).not.toMatch(/\p{Script=Han}/u);
  for (const [code, text] of Object.entries({
    "chapter.title.too_long": "game sidebar", "detail.name": "custom:example",
    "reward.command": quest.id, "bounty.pool_size": "starter",
  })) {
    expect(en.find(issue => issue.code === code)?.message).toContain(text);
    expect(zh.find(issue => issue.code === code)?.message).toMatch(/\p{Script=Han}/u);
  }
});
