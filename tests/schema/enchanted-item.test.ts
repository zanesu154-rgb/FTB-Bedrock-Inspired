import { expect, it } from "vitest";
import { withResource } from "../../src/editor/resourceCatalog";
import { canonicalize } from "../../src/export/configJs";
import { conditionIconItem } from "../../src/schema/conditionArt";
import { defaultConditionText } from "../../src/export/detailUi";
import { ENCHANTS, enchantIds, enchantKey, enchantTargets } from "../../src/schema/enchant";
import { questConfigSchema, type Condition } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { message } from "../../src/i18n/messages";
import { context, loadSampleConfig } from "../helpers";

type Entry = Extract<Condition, { type: "enchanted_item" }>;
const need = (name: string, level = 1) => ({ id: "minecraft:" + name, level });
const entry = (extra: Partial<Entry> = {}): Entry => ({ id: "magic", type: "enchanted_item", target: "weapon", enchantments: [need("sharpness", 3)], count: 1, ...extra });
const locales = ["zh_CN", "en_US", "ja_JP", "ko_KR", "vi_VN", "ru_RU", "fr_FR", "pt_BR"] as const;

it("describes the gear, the enchantments and how many", () => {
  const text = (extra: Partial<Entry>, locale: "zh_CN" | "en_US" = "en_US") => defaultConditionText(entry(extra), locale, key => key, { "minecraft:diamond_sword": { zh_CN: "\u94bb\u77f3\u5251", en_US: "Diamond Sword" } });
  expect(text({})).toBe("Any weapon with Sharpness III");
  expect(text({}, "zh_CN")).toBe("拥有 1 件锋利 III 的任意武器");
  expect(text({ target: "armor", enchantments: [need("mending")], count: 4 }, "zh_CN")).toBe("拥有 4 件经验修补的任意护甲");
  expect(text({ itemId: "minecraft:diamond_sword", enchantments: [] }, "zh_CN")).toBe("拥有 1 件任意附魔的钻石剑");
  expect(text({ enchantments: [need("sharpness", 5), need("mending")] })).toBe("Any weapon with Sharpness V, Mending");
  expect(text({ enchantments: [need("sharpness", 5), need("smite")], match: "any" })).toBe("Any weapon with Sharpness V or Smite I");
  expect(text({ target: "armor", enchantments: [need("protection")], count: 4 })).toBe("Any armor with Protection I (4 items)");
  expect(text({ itemId: "minecraft:diamond_sword", enchantments: [] })).toBe("Diamond Sword with any enchantment");
  for (const locale of locales) {
    for (const target of enchantTargets) for (const count of [1, 2]) expect(defaultConditionText(entry({ target, count }), locale as "en_US", key => key, {}, locale)).not.toMatch(/ui\.|\{/);
    const names = enchantIds.map(id => message(locale, enchantKey(id)));
    expect(names.join()).not.toContain("ui.enchant");
    expect(new Set(names).size).toBe(42);
  }
});

it("exports only what the script needs", () => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests[0];
  quest.conditions = [entry({ match: "any" }), entry({ id: "b", target: "any", itemId: "minecraft:bow", itemIds: ["minecraft:crossbow"], enchantments: [need("mending"), need("infinity")], match: "any", count: 2 })];
  expect(questConfigSchema.safeParse(config).success).toBe(true);
  expect((canonicalize(config).campaigns[0].quests[0] as { conditions: unknown[] }).conditions).toEqual([
    { id: "magic", type: "enchanted_item", target: "weapon", enchantments: [need("sharpness", 3)], count: 1 },
    { id: "b", type: "enchanted_item", itemId: "minecraft:bow", ids: ["minecraft:bow", "minecraft:crossbow"], enchantments: [need("mending"), need("infinity")], match: "any", count: 2 },
  ]);
  for (const bad of [{ count: 0 }, { count: 65 }, { enchantments: [need("sharpness", 0)] }, { enchantments: [need("nope")] }, { enchantments: [need("sharpness"), need("sharpness", 2)] }]) {
    quest.conditions = [entry(bad)];
    expect(questConfigSchema.safeParse(config).success).toBe(false);
  }
});

it("keeps the enchantments when the item changes, and picks an icon", () => {
  const sword = entry({ target: "any", itemId: "minecraft:diamond_sword" });
  expect(withResource(sword, "minecraft:iron_sword", undefined, ["minecraft:stone_sword"])).toEqual({ ...sword, itemId: "minecraft:iron_sword", itemIds: ["minecraft:stone_sword"] });
  expect([entry(), entry({ target: "armor" }), entry({ target: "any" }), sword].map(conditionIconItem))
    .toEqual(["minecraft:iron_sword", "minecraft:iron_chestplate", "minecraft:enchanted_book", "minecraft:diamond_sword"]);
});

it("warns about what survival does not allow", () => {
  const config = loadSampleConfig();
  const codes = (extra: Partial<Entry>) => {
    config.campaigns[0].quests[0].conditions = [entry(extra)];
    return validate(config, context()).filter(issue => issue.code.startsWith("enchant.")).map(issue => `${issue.severity} ${issue.code}`);
  };
  expect(codes({})).toEqual([]);
  expect(codes({ enchantments: [need("sharpness", 6)] })).toEqual(["warning enchant.level"]);
  expect(codes({ enchantments: [need("sharpness"), need("smite")] })).toEqual(["warning enchant.conflict"]);
  expect(codes({ enchantments: [need("sharpness"), need("smite")], match: "any" })).toEqual([]);
  expect(codes({ target: "armor" })).toEqual(["warning enchant.item"]);
  // An axe is a weapon and a tool.
  expect(codes({ enchantments: [need("efficiency")] })).toEqual([]);
  expect(codes({ target: "tool" })).toEqual([]);
  expect(codes({ target: "any", itemId: "minecraft:iron_pickaxe" })).toEqual(["warning enchant.item"]);
  expect(codes({ target: "any", itemId: "minecraft:iron_pickaxe", itemIds: ["minecraft:iron_axe"] })).toEqual([]);
  expect(codes({ target: "any", itemId: "demo:relic" })).toEqual([]);
  expect(codes({ target: "any", itemId: "minecraft:enchanted_book" })).toEqual([]);
  expect(Object.values(ENCHANTS).every(({ max, on }) => max >= 1 && on.length > 0)).toBe(true);
});
