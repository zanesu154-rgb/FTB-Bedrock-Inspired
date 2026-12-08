import { describe, expect, it } from "vitest";
import { canonicalize } from "../../src/export/configJs";
import { detailLanguage, questDetailUi } from "../../src/export/detailUi";
import { questConfigSchema, type QuestConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { context, minimal } from "../helpers";

const when = {
  dimension: "minecraft:nether",
  biome: ["minecraft:hell"],
  height: { min: 60, max: 80 },
  area: { dimensionId: "minecraft:nether", min: [0, 60, 0], max: [10, 80, 10] },
  time: "night" as const,
};

function config(conditions: unknown[]): QuestConfig {
  const next = minimal();
  next.campaigns[0].quests[0].conditions = conditions as QuestConfig["campaigns"][0]["quests"][0]["conditions"];
  return next;
}

describe("when schema", () => {
  it("accepts when on the five event conditions and rejects it elsewhere", () => {
    for (const condition of [
      { id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when },
      { id: "c", type: "break_block", blockId: "minecraft:netherrack", count: 1, when },
      { id: "c", type: "place_block", blockId: "minecraft:netherrack", count: 1, when },
      { id: "c", type: "use_item", itemId: "minecraft:bow", count: 1, when },
      { id: "c", type: "interact_entity", entityId: "minecraft:zombie", count: 1, when },
    ]) {
      expect(questConfigSchema.safeParse(config([condition])).success, condition.type).toBe(true);
    }
    for (const condition of [
      { id: "c", type: "collect", itemId: "minecraft:oak_log", count: 1, when },
      { id: "c", type: "reach_dimension", dimensionId: "minecraft:nether", when },
      { id: "c", type: "reach_biome", biomeId: "minecraft:hell", when },
      { id: "c", type: "reach_height", y: 64, direction: "above", when },
      { id: "c", type: "reach_area", dimensionId: "minecraft:overworld", min: [0, 0, 0], max: [1, 1, 1], when },
      { id: "c", type: "has_tag", tag: "quest", when },
      { id: "c", type: "scoreboard", objective: "score", min: 1, when },
      { id: "c", type: "script_event", eventId: "demo:signal", when },
      { id: "c", type: "checkmark", when },
    ]) {
      expect(questConfigSchema.safeParse(config([condition])).success, condition.type).toBe(false);
    }
  });

  it("omits an empty when object and rejects weather", () => {
    const parsed = questConfigSchema.parse(config([
      { id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: {} },
    ]));
    expect(JSON.stringify(canonicalize(parsed))).not.toContain("when");
    expect(questConfigSchema.safeParse(config([
      { id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: { weather: "rain" } },
    ])).success).toBe(false);
  });

  it("checks height, area, dimension agreement, and biome lists", () => {
    const kill = (value: unknown) => config([{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: value }]);
    expect(questConfigSchema.safeParse(kill({ height: { min: 10 } })).success).toBe(true);
    expect(questConfigSchema.safeParse(kill({ height: { max: 10 } })).success).toBe(true);
    expect(questConfigSchema.safeParse(kill({ height: { min: 10, max: 10 } })).success).toBe(true);
    const high = questConfigSchema.safeParse(kill({ height: { min: 11, max: 10 } }));
    expect(high.success).toBe(false);
    if (!high.success) expect(high.error.issues.some(issue => issue.path.join(".").includes("height"))).toBe(true);
    expect(questConfigSchema.safeParse(kill({ height: {} })).success).toBe(false);
    const area = questConfigSchema.safeParse(kill({
      area: { dimensionId: "minecraft:overworld", min: [1, 0, 0], max: [0, 1, 1] },
    }));
    expect(area.success).toBe(false);
    if (!area.success) expect(area.error.issues.some(issue => issue.path.includes("max"))).toBe(true);
    const mismatch = questConfigSchema.safeParse(kill({
      dimension: "minecraft:overworld",
      area: { dimensionId: "minecraft:nether", min: [0, 0, 0], max: [1, 1, 1] },
    }));
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) expect(mismatch.error.issues.some(issue => issue.message.includes("维度必须与区域维度一致"))).toBe(true);
    expect(questConfigSchema.safeParse(kill({ biome: [] })).success).toBe(false);
    expect(questConfigSchema.safeParse(kill({ biome: ["minecraft:hell", "minecraft:hell"] })).success).toBe(false);
    expect(questConfigSchema.safeParse(kill({ biome: Array.from({ length: 9 }, (_, i) => `minecraft:biome_${i}`) })).success).toBe(false);
    const raw = kill({ biome: ["minecraft:hell", "minecraft:hell"], height: {} });
    const issues = validate(raw, context());
    expect(issues.some(issue => issue.code === "when.biome" && issue.loc?.field === "conditions.0.when")).toBe(true);
    expect(issues.some(issue => issue.code === "when.height")).toBe(true);
  });

  it("appends the where-and-when clause and a time icon only when time is set", () => {
    const parsed = questConfigSchema.parse(config([
      { id: "c", type: "kill", entityId: "minecraft:zombie", count: 1, when: { dimension: "minecraft:nether", time: "night" }, textKey: "tzgq.custom.kill" },
    ]));
    const quest = parsed.campaigns[0].quests[0];
    const lang = detailLanguage([{ id: quest.id, quest }], {
      en_US: { "tzgq.ui.kill": "Defeat %1", "tzgq.custom.kill": "Slay the zombie" },
      zh_CN: { "tzgq.ui.kill": "击败 %1", "tzgq.custom.kill": "击杀僵尸" },
    });
    expect(lang.zh_CN[`tzgq.detail.${quest.id}.condition.0`]).toBe("击杀僵尸 · 在下界 · 夜晚");
    expect(lang.en_US[`tzgq.detail.${quest.id}.condition.0`]).toBe("Slay the zombie · In the Nether · Night");
    const body = JSON.stringify(questDetailUi(quest, "test", 40));
    expect(body).toContain("textures/tzgq/time_night");
    const plain = questConfigSchema.parse(config([
      { id: "c", type: "kill", entityId: "minecraft:zombie", count: 1 },
    ])).campaigns[0].quests[0];
    expect(JSON.stringify(questDetailUi(plain, "test", 40))).not.toContain("time_night");
  });
});
