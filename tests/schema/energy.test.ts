import { expect, it } from "vitest";
import { conditionTargets, supportsAnyOf } from "../../src/schema/anyOf";
import { contentId, formatBuckets, formatEnergy, knownContents, packContents, parseBuckets, parseEnergy, tankProblem } from "../../src/schema/energy";
import { validate } from "../../src/schema/validate";
import { questConfigSchema, type Condition } from "../../src/schema/quest";
import { chapterRequirements } from "../../src/export/chapterRequirements";
import { canonicalize } from "../../src/export/configJs";
import { defaultConditionText } from "../../src/export/detailUi";
import { withStored } from "../../src/editor/forms/EntryCards";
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

it("takes liquids and gases in buckets and keeps mB", () => {
  expect(["1", "0.5", "0.001", "32", "2K", "1.5m", "1,000", "1T"].map(parseBuckets)).toEqual([1000, 500, 1, 32000, 2e6, 1.5e9, 1e6, 1e15]);
  expect(["", "0", "-1", "0.0001", "2T", "1P", "K", "8 mB"].map(parseBuckets)).toEqual(Array(8).fill(undefined));
  expect([1, 500, 1000, 1234, 32000, 2e6].map(formatBuckets)).toEqual(["0.001", "0.5", "1", "1.234", "32", "2K"]);
  for (const amount of [1, 7, 1001, 123457, 2e6, 1234567]) expect(parseBuckets(formatBuckets(amount))).toBe(amount);
});

it("reads the name of a liquid or gas as players type it", () => {
  expect(["Hydrogen", "hydrogen gas", " HYDROGEN_GAS "].map(name => contentId(name, "gas"))).toEqual(Array(3).fill("hydrogen"));
  expect(contentId("Liquid  Oxygen", "liquid")).toBe("liquid_oxygen");
  expect(contentId("\u6c34", "liquid")).toBeUndefined();
  const names = (id: string) => ({ ["entity:utilitycraft:" + id]: {} });
  const resources = { ...names("fluid_tank_water"), ...names("fluid_tank_molten_iron"), ...names("gas_tank_argon_gas") } as unknown as ImportedResources;
  expect([packContents("liquid", resources), packContents("gas", resources)]).toEqual([["molten_iron"], ["argon"]]);
});

it("describes liquids and gases with translated names", () => {
  const text = (extra: Parameters<typeof energy>[0], locale: "zh_CN" | "en_US") => defaultConditionText(energy({ amount: 32000, ...extra }), locale, key => key, {});
  expect(text({ resource: "liquid", content: "diesel", target: "tank" }, "en_US")).toBe("Liquid tank within 8 blocks holding at least 32 buckets of Diesel");
  expect(text({ resource: "liquid", content: "diesel", target: "tank" }, "zh_CN")).toBe("8 \u683c\u5185\u6709\u6db2\u4f53\u7f50\u5b58\u6709\u81f3\u5c11 32 \u6876\u67f4\u6cb9");
  expect(text({ resource: "gas", amount: 1000 }, "en_US")).toBe("Any machine or tank within 8 blocks holding at least 1 bucket of any gas");
  expect(text({ resource: "liquid", content: "molten_iron", target: "machine" }, "en_US")).toContain("Machine within 8 blocks holding at least 32 buckets of Molten Iron");
  for (const locale of ["zh_CN", "en_US", "ja_JP", "ko_KR", "vi_VN", "ru_RU", "fr_FR", "pt_BR"] as const) for (const resource of ["liquid", "gas"] as const)
    for (const content of knownContents[resource]) expect(defaultConditionText(energy({ resource, content, target: "tank" }), locale as "en_US", key => key, {}, locale)).not.toMatch(/ui\.|\{/);
});

it("switches between energy, liquids and gases", () => {
  const diesel = energy({ resource: "liquid", content: "diesel", target: "tank", amount: 5000 });
  expect(withStored(diesel, "gas")).toEqual(energy({ resource: "gas", target: "tank", amount: 5000 }));
  expect(withStored(diesel, undefined)).toEqual(energy({ target: "battery" }));
  expect(withStored(energy({ target: "battery" }), "liquid")).toEqual(energy({ resource: "liquid", target: "tank", amount: 8000 }));
  expect(withStored(energy({ blockId: "utilitycraft:crusher" }), "gas").blockId).toBe("utilitycraft:basic_gas_tank");
  expect(withStored(energy({ blockId: "utilitycraft:infuser" }), "gas").blockId).toBe("utilitycraft:infuser");
});

it("exports liquids and gases, and warns about tanks that cannot hold them", () => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests[0];
  quest.conditions = [energy({ resource: "gas", content: "hydrogen", target: "tank", amount: 8000 })];
  expect(questConfigSchema.safeParse(config).success).toBe(true);
  expect((canonicalize(config).campaigns[0].quests[0] as { conditions: unknown[] }).conditions)
    .toEqual([{ id: "power", type: "nearby_energy", resource: "gas", content: "hydrogen", target: "tank", amount: 8000, radius: 8 }]);
  const codes = (extra: Parameters<typeof energy>[0]) => {
    quest.conditions = [energy(extra)];
    return validate(config, context()).filter(issue => /^energy\.(target|tank)/.test(issue.code)).map(issue => issue.code);
  };
  expect(codes({ target: "tank" })).toEqual(["energy.target"]);
  expect(codes({ content: "water" })).toEqual(["energy.target"]);
  expect(codes({ resource: "gas", target: "battery" })).toEqual(["energy.target"]);
  expect(codes({ resource: "gas", blockId: "utilitycraft:basic_gas_tank", amount: 9000 })).toEqual(["energy.tank"]);
  const [small, large, gas] = ["utilitycraft:basic_fluid_tank", "utilitycraft:ultimate_fluid_tank", "utilitycraft:basic_gas_tank"];
  expect([tankProblem("liquid", [small], 8000), tankProblem("liquid", [small], 8001), tankProblem("liquid", [small, large], 8001), tankProblem("liquid", [gas], 1),
    tankProblem("liquid", [gas, "utilitycraft:magmator"], 9e9), tankProblem(undefined, [small], 1)]).toEqual([undefined, "size", undefined, "kind", undefined, "kind"]);
});
