import { expect, it } from "vitest";
import { entryTarget } from "../../src/editor/resourceCatalog";
import { lotteryCellText, questDetailUi } from "../../src/export/detailUi";
import type { UiControl } from "../../src/export/jsonUi";
import { lotteryTag } from "../../src/export/lottery";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { usedVanillaIcons } from "../../src/export/releaseIcons";
import type { LeafReward, Quest } from "../../src/schema/quest";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, node, withLang } from "../helpers";

function bundle(): Extract<LeafReward, { type: "bundle" }> {
  return { type: "bundle", textKey: "tzgq.kit", rarity: "epic", items: [
    { itemId: "minecraft:iron_sword", count: 1 },
    { itemId: "minecraft:apple", count: "2-5" },
  ] };
}

function rewards(leaf: LeafReward): Quest["rewards"] {
  return [
    { id: "choose", type: "choice", options: [leaf, { type: "xp", amount: 1, unit: "levels" }] },
    { id: "roll", type: "random", pool: [{ reward: leaf, weight: 1 }] },
  ];
}

function controls(ui: UiControl) {
  const named = new Map<string, UiControl>();
  const slots = new Set<number>();
  function visit(control: UiControl) {
    if (typeof control.collection_index === "number") slots.add(control.collection_index);
    for (const group of control.controls ?? []) for (const [name, child] of Object.entries(group)) {
      named.set(name, child);
      visit(child);
    }
  }
  visit(ui);
  return { named, slots };
}

it("uses the current first item or override for choice, idle and rolling cells without extra slots", () => {
  const kit = bundle();
  const textures = new Map([["minecraft:iron_sword", "sword"], ["minecraft:apple", "apple"], ["mod:icon", "override"]]);
  const render = (leaf: LeafReward) => controls(questDetailUi(node("kit", { rewards: rewards(leaf) }), "kit", 10, undefined, textures));
  const ordinary = render({ type: "item", ...kit.items[0] });
  const verify = (id: string) => {
    const { named, slots } = render(kit);
    expect(slots).toEqual(ordinary.slots);
    expect(entryTarget(kit)?.id).toBe(id);
    expect(named.get("option_icon_0")?.texture).toBe(textures.get(id));
    expect(named.get("idle_3")?.texture).toBe(textures.get(id));
    expect(lotteryCellText(kit, textures)).toBe(textures.get(id));
    expect(named.get("option_count_0")).toBeUndefined();
    expect(named.get("frame_epic")?.texture).toBe("textures/tzgq/lot_frame_3");
    expect(lotteryTag(1, 0, 0, "done", kit)).toContain("|rar:3|");
  };
  verify("minecraft:iron_sword");
  kit.items.reverse();
  verify("minecraft:apple");
  kit.icon = "mod:icon";
  verify("mod:icon");
});

it("exports the selected bundle texture into the lottery table, including a standalone uploaded icon", async () => {
  const config = minimal();
  const kit = bundle();
  config.campaigns[0].quests[0].rewards = rewards(kit);
  expect(usedVanillaIcons(config)).toContain("minecraft:iron_sword");
  expect(usedVanillaIcons(config)).not.toContain("minecraft:apple");
  kit.icon = "minecraft:emerald";
  expect(usedVanillaIcons(config)).toContain("minecraft:emerald");
  expect(usedVanillaIcons(config)).not.toContain("minecraft:iron_sword");
  kit.icon = "custom_kit";
  const { lang, skin } = withLang(config);
  for (const locale of ["zh_CN", "en_US"] as const) lang[locale][kit.textKey] = "Kit";
  const png = encodePNG(new Uint8Array(64 * 64 * 4).fill(255), 64, 64);
  const { files } = await buildPackFiles({ config, skin, lang, template: loadTemplate(), loadFrame: loadPublicFrame,
    uploads: new Map([[kit.icon, png]]), identity: newIdentity("Kit") });
  expect(files.get("Quests_RP/textures/tzgq/custom_kit_active.png")).toEqual(png);
  expect(new TextDecoder().decode(files.get("Quests_BP/scripts/generated/lottery.js"))).toContain("textures/tzgq/custom_kit_active");
});

it("binds a single frame in rolling slots and preserves animated art for the idle reel", async () => {
  const config = minimal();
  const kit = { ...bundle(), icon: "minecraft:compass" };
  config.campaigns[0].quests[0].rewards = rewards(kit);
  const { lang, skin } = withLang(config);
  lang.en_US[kit.textKey] = lang.zh_CN[kit.textKey] = "Explorer";
  const frames = [64, 255].map(value => encodePNG(new Uint8Array(64 * 64 * 4).fill(value), 64, 64));
  const { files } = await buildPackFiles({ config, skin, lang, template: loadTemplate(), loadFrame: loadPublicFrame,
    releaseIconSequences: new Map([[kit.icon, frames]]), identity: newIdentity("Explorer") });
  expect(files.get("Quests_RP/textures/tzgq/icons/compass.png")).toEqual(frames[0]);
  expect(new TextDecoder().decode(files.get("Quests_BP/scripts/generated/lottery.js"))).toContain("textures/tzgq/icons/compass");
  expect(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"))).toContain("textures/tzgq/strips/compass");
});

it("ships the score grant only with a scoreboard reward", async () => {
  const build = async (rewards: Quest["rewards"]) => {
    const config = minimal();
    config.campaigns[0].quests[0].rewards = rewards;
    const { lang, skin } = withLang(config);
    const { files } = await buildPackFiles({ config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity("score") } as never);
    return new TextDecoder().decode(files.get("Quests_BP/scripts/rewards/index.js"));
  };
  const plain = await build([{ id: "xp", type: "xp", amount: 1, unit: "points" }]);
  expect(plain).not.toMatch(/score/i);
  const scored = await build([{ id: "s", type: "scoreboard", objective: "coins", amount: 1 }]);
  expect(scored).toContain('import { addScore } from "../bounty/index.js";');
  expect(scored).toContain('reward.type !== "scoreboard"');
  expect(scored).not.toContain("@score");
});
