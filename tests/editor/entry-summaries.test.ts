import { expect, it } from "vitest";
import { conditionSummary, listSummary, rewardSummary } from "../../src/editor/forms/summaries";
import type { Condition, Reward } from "../../src/schema/quest";

const conditions: [Condition, string, string][] = [
  [{ id: "c", type: "collect", itemId: "demo:torch", count: 3 }, "收集 3 个 火把", "Collect 3 × Torch"],
  [{ id: "c", type: "collect", itemId: "demo:torch", count: 3, consume: true }, "提交 3 个 火把（会被消耗）", "Submit 3 × Torch (consumed)"],
  [{ id: "c", type: "kill", entityId: "demo:zombie", count: 5 }, "击杀 5 只 僵尸", "Defeat 5 × Zombie"],
  [{ id: "c", type: "reach_dimension", dimensionId: "demo:nether" }, "到达 demo:nether", "Reach demo:nether"],
  [{ id: "c", type: "reach_biome", biomeId: "demo:plains" }, "到达 demo:plains 群系", "Reach the demo:plains biome"],
  [{ id: "c", type: "checkmark" }, "手动勾选完成", "Check off manually"],
];
const rewards: [Reward, string, string][] = [
  [{ id: "r", type: "item", itemId: "demo:torch", count: 3 }, "3 个 火把", "3 × Torch"],
  [{ id: "r", type: "xp", amount: 50, unit: "points" }, "50 点经验", "50 XP points"],
  [{ id: "r", type: "xp", amount: 5, unit: "levels" }, "5 级经验", "5 XP levels"],
];
const itemNames = { "demo:torch": { zh_CN: "火把", en_US: "Torch" } };
const lang = { zh_CN: { "entity.demo:zombie.name": "僵尸" }, en_US: { "entity.demo:zombie.name": "Zombie" } };

it.each(conditions)("summarizes condition %j in both languages", (entry, zh, en) => {
  expect(conditionSummary(entry, { locale: "zh_CN", itemNames, lang })).toBe(zh);
  expect(conditionSummary(entry, { locale: "en_US", itemNames, lang })).toBe(en);
});
it.each(rewards)("summarizes reward %j in both languages", (entry, zh, en) => {
  expect(rewardSummary(entry, { locale: "zh_CN", itemNames })).toBe(zh);
  expect(rewardSummary(entry, { locale: "en_US", itemNames })).toBe(en);
});

it("summarizes empty, single and multiple entries under collapsed headings", () => {
  const describe = (entry: string) => entry;
  expect(listSummary([], describe, "zh_CN")).toBe("无");
  expect(listSummary([], describe, "en_US")).toBe("None");
  expect(listSummary(["收集 3 个 火把"], describe, "zh_CN")).toBe("收集 3 个 火把");
  expect(listSummary(["火把", "钻石"], describe, "zh_CN")).toBe("火把 等 2 项");
  expect(listSummary(["Torch", "Diamond"], describe, "en_US")).toBe("Torch (2 total)");
});
