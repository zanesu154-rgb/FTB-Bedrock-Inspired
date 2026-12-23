import { expect, it } from "vitest";
import { conditionTargets, supportsAnyOf } from "../../src/schema/anyOf";
import { formatEnergy, parseEnergy } from "../../src/schema/energy";
import { validate } from "../../src/schema/validate";
import { questConfigSchema, type Condition } from "../../src/schema/quest";
import { chapterRequirements } from "../../src/export/chapterRequirements";
import { canonicalize } from "../../src/export/configJs";
import { defaultConditionText } from "../../src/export/detailUi";
import { withResource } from "../../src/editor/resourceCatalog";
import type { ImportedResources } from "../../src/editor/mainPack";
import { context, loadSampleConfig } from "../helpers";

const energy = (extra: Partial<Extract<Condition, { type: "nearby_energy" }>> = {}): Extract<Condition, { type: "nearby_energy" }> =>
  ({ id: "power", type: "nearby_energy", target: "any", amount: 64000, radius: 8, ...extra });

it("reads and writes short amounts", () => {
  expect(["64K", "64k", "64000", "64,000", "1.5M", "2 G", "1.5 MDE", "1P", "0.5K"].map(parseEnergy)).toEqual([64000, 64000, 64000, 64000, 1.5e6, 2e9, 1.5e6, 1e15, 500]);
  expect(["", "0", "-1", "1.5", "2P", "1.0001K", "K", "64X", "1e5"].map(parseEnergy)).toEqual(Array(9).fill(undefined));
  expect([1, 999, 1000, 64000, 1234567, 1.5e6, 4096000, 1e9, 1e15].map(formatEnergy)).toEqual(["1", "999", "1K", "64K", "1234567", "1.5M", "4.096M", "1G", "1P"]);
  for (const amount of [1, 999, 1234567, 4096000, 1e15]) expect(parseEnergy(formatEnergy(amount))).toBe(amount);
});

it("treats a chosen block like other block targets and keeps the rest of the entry", () => {
  expect(supportsAnyOf(energy())).toBe(false);
  const crusher = withResource(energy({ blockId: "utilitycraft:crusher" }), "utilitycraft:infuser", undefined, ["utilitycraft:crusher"]);
  expect(crusher).toEqual(energy({ blockId: "utilitycraft:infuser", blockIds: ["utilitycraft:crusher"] }));
  expect(conditionTargets(crusher as Condition)).toEqual(["utilitycraft:infuser", "utilitycraft:crusher"]);
});

it("describes the condition", () => {
  const text = (entry: Condition, locale: "zh_CN" | "en_US") => defaultConditionText(entry, locale, key => key, { "utilitycraft:crusher": { zh_CN: "粉碎机", en_US: "Crusher" } });
  expect(text(energy({ target: "battery", amount: 1e6 }), "zh_CN")).toBe("8 格内有电池存有至少 1M DE");
  expect(text(energy({ blockId: "utilitycraft:crusher" }), "zh_CN")).toBe("8 格内有粉碎机存有至少 64K DE");
  expect(text(energy({ blockId: "utilitycraft:crusher" }), "en_US")).toBe("Crusher within 8 blocks holding at least 64K DE");
});

it("exports the condition, needs the pack and warns while it is not imported", () => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests[0];
  quest.conditions = [energy({ target: "battery" }), energy({ id: "block", blockId: "utilitycraft:crusher" })];
  expect(questConfigSchema.safeParse(config).success).toBe(true);
  const exported = canonicalize(config).campaigns[0].quests[0] as { conditions: unknown[] };
  expect(exported.conditions).toEqual([{ id: "power", type: "nearby_energy", target: "battery", amount: 64000, radius: 8 },
    { id: "block", type: "nearby_energy", blockId: "utilitycraft:crusher", amount: 64000, radius: 8 }]);
  const codes = (resources?: ImportedResources) => validate(config, context({ importedResources: resources })).filter(issue => issue.code.startsWith("energy.")).map(issue => issue.code);
  expect(codes()).toEqual(["energy.pack", "energy.pack"]);
  const packs = [{ name: "UtilityCraft" }];
  const resources = { "entity:utilitycraft:machine_entity": { kind: "entity", id: "utilitycraft:machine_entity", names: {}, packs },
    "utilitycraft:crusher": { kind: "block", id: "utilitycraft:crusher", names: {}, packs } } as unknown as ImportedResources;
  expect(codes(resources)).toEqual([]);
  quest.conditions = [energy({ amount: 0, radius: 40 })];
  expect(codes(resources)).toEqual(["energy.radius", "energy.amount"]);
  quest.conditions = [energy()];
  expect(chapterRequirements(config, resources).trail[quest.chapterId].packs).toEqual(packs);
});
