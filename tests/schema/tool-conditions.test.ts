import { conditionPlaceholder, editLanguage } from "../../src/editor/editLanguage";
import { detailLanguage } from "../../src/export/detailUi";
import { expect, it } from "vitest";
import { minimal, context } from "../helpers";
import { parseConfig, type Condition } from "../../src/schema/quest";
import { canonicalize } from "../../src/export/configJs";
import { conditionSummary } from "../../src/editor/forms/summaries";
import { resourceReferences } from "../../src/editor/packReferences";
import { chapterRequirements } from "../../src/export/chapterRequirements";
import { requiredMainPacks, usedImportedResources } from "../../src/export/importedIcons";
import { validate } from "../../src/schema/validate";
import { hasUseComponent } from "../../src/schema/useOnBlock";
import type { ImportedResources } from "../../src/editor/mainPack";

const mine = { id: "a", type: "break_block" as const, blockId: "minecraft:stone", count: 1 };
const use = { id: "b", type: "use_item" as const, itemId: "minecraft:bone_meal", count: 1 };
const held = { itemIds: ["tools:hammer"], empty: true as const, itemTag: "tools:tag" };
const onBlock = { blockIds: ["extra:rock"], sneaking: true as const };
function book(...conditions: unknown[]) {
  const config = minimal();
  config.campaigns[0].quests[0].conditions = conditions as Condition[];
  return config;
}

it("round trips the three held alternatives, sneaking and the 1–8 ID boundary", () => {
  const ids = Array.from({ length: 8 }, (_, i) => "demo:item" + i);
  const config = book({ ...mine, when: { held } }, { ...use, when: { onBlock } });
  expect(parseConfig(JSON.parse(JSON.stringify(config)))).toEqual(config);
  expect((canonicalize(config).campaigns[0].quests[0] as { conditions: unknown }).conditions).toMatchObject([{ when: { held } }, { when: { onBlock } }]);
  expect(() => parseConfig(book({ ...mine, when: { held: { itemIds: ids } } },
    { ...use, when: { onBlock: { blockIds: ids } } }))).not.toThrow();
  for (const invalid of [[], [...ids, "demo:nine"], ["invalid"], ["m:a", "m:a"]]) {
    expect(() => parseConfig(book({ ...mine, when: { held: { itemIds: invalid } } }))).toThrow();
    expect(() => parseConfig(book({ ...use, when: { onBlock: { blockIds: invalid } } }))).toThrow();
  }
  for (const invalid of [{ ...mine, when: { held: {} } }, { ...use, when: { held } }, { ...mine, when: { onBlock } },
    { ...mine, type: "place_block", when: { held } }, { ...mine, when: { held: { itemTag: "bad" } } }]) {
    expect(() => parseConfig(book(invalid))).toThrow();
    expect(validate(book(invalid), context()).some(i => i.severity === "error" && i.loc?.field?.startsWith("conditions.0.when."))).toBe(true);
  }
});

it("tracks held and onBlock pack references without treating a tag as an item", () => {
  const config = book({ ...mine, when: { held } }, { ...use, when: { onBlock } });
  const resources: ImportedResources = {
    "tools:hammer": { id: "tools:hammer", kind: "item", names: {}, packs: [{ name: "Tools" }] },
    "extra:rock": { id: "extra:rock", kind: "block", names: {}, packs: [{ name: "Rock" }] },
  };
  expect(resourceReferences(config, new Set([...Object.keys(resources), held.itemTag])).map(r => r.loc.field))
    .toEqual(["conditions.0.when.held.itemIds.0", "conditions.1.when.onBlock.blockIds.0"]);
  expect(chapterRequirements(config, resources).trail.start.probes.map(p => p.id)).toEqual(Object.keys(resources));
  expect(requiredMainPacks(usedImportedResources(config, resources).values()).map(p => p.name)).toEqual(["Rock", "Tools"]);
  const [a, b] = config.campaigns[0].quests[0].conditions;
  expect(conditionSummary(a, { locale: "zh_CN" })).toMatch(/tools:hammer.*#tools:tag.*空手.*破坏/);
  expect(conditionSummary(b, { locale: "zh_CN" })).toMatch(/潜行对 extra:rock 使用 .* 1 次/);
});

it("warns for empty-hand drops, unreliable vanilla interactions and script-only tools", () => {
  const itemId = "tools:hammer";
  const importedResources: ImportedResources = {
    [itemId]: { id: itemId, kind: "item", names: {}, packs: [], hasUseComponent: hasUseComponent({ "tools:dig": {} }) },
  };
  const warnings = (entry: Condition) => validate(book(entry), context({ importedResources }))
    .filter(i => i.severity === "warning" && i.code.startsWith("ui.tool.")).map(i => i.code);
  expect(warnings({ ...use, itemId })).toEqual(["ui.tool.noUse"]);
  expect(warnings({ ...use, itemId, when: { onBlock } })).toEqual([]);
  expect(warnings({ ...mine, when: { held: { empty: true } } })).toEqual(["ui.tool.drop"]);
  expect(warnings({ ...mine, when: { held } })).toEqual([]);
  expect(warnings({ ...use, itemId: "minecraft:apple", when: { onBlock } })).toEqual(["ui.tool.unreliable"]);
  expect(hasUseComponent({ "minecraft:use_modifiers": {} })).toBe(true);
});

it.each([
  ["zh_CN", "潜行对 泥土 使用 锤子 3 次", "对泥土 使用 3 次锤子", "潜行使用 锤子 3 次"],
  ["en_US", "Use Hammer on Dirt while sneaking (3)", "Use Hammer 3 times on Dirt", "Use Hammer while sneaking (3)"],
] as const)("keeps %s summaries, detail placeholders and game text aligned", (locale, sneak, normal, untargeted) => {
  const itemNames = {
    "tools:hammer": { en_US: "Hammer", zh_CN: "锤子" },
    "extra:rock": { en_US: "Dirt", zh_CN: "泥土" },
  };
  for (const [target, expected] of [
    [onBlock, sneak], [{ blockIds: onBlock.blockIds }, normal],
    // Formatting fallback for incomplete editor data. Saved targets still require 1–8 blocks.
    [{ blockIds: [], sneaking: true }, untargeted],
  ] as const) {
    const quest = book({ ...use, itemId: "tools:hammer", count: 3, when: { onBlock: target } }).campaigns[0].quests[0];
    const condition = quest.conditions[0];
    expect(conditionSummary(condition, { locale, itemNames })).toBe(expected);
    expect(conditionPlaceholder(condition, { locale, itemNames })).toBe(expected);
    const strings = detailLanguage([{ id: "q1", quest }], editLanguage, itemNames);
    expect(strings[locale]["tzgq.detail.q1.condition.0"].replace(/§[er]/g, "")).toBe(expected);
  }
});

it.each([
  { ...mine, when: { held: { itemIds: ["tools:hammer"] } } },
  { ...mine, when: { held: { itemIds: ["tools:hammer", "minecraft:iron_pickaxe"] } } },
  { ...mine, when: { held: { itemTag: "minecraft:is_pickaxe" } } },
  { ...mine, when: { held: { empty: true } } },
  { ...mine, when: { dimension: "minecraft:overworld", biome: ["minecraft:plains"] } },
  { ...use, when: { onBlock } },
])("keeps custom text intact for $type with $when", entry => {
  const key = "tzgq.campaign.trail.quest.ready.cond." + entry.id;
  const quest = book({ ...entry, textKey: key }).campaigns[0].quests[0];
  const lang = {
    ...editLanguage,
    en_US: { ...editLanguage.en_US, [key]: "Follow the instructions" },
    zh_CN: { ...editLanguage.zh_CN, [key]: "按提示操作" },
  };
  const strings = detailLanguage([{ id: "q1", quest }], lang);
  for (const locale of ["en_US", "zh_CN"] as const) {
    const expected = lang[locale][key];
    expect(strings[locale]["tzgq.detail.q1.condition.0"]).toBe(expected);
    expect(conditionSummary(quest.conditions[0], { locale, lang })).toBe(expected);
    expect(conditionPlaceholder(quest.conditions[0], { locale, lang })).toBe(expected);
  }
});
