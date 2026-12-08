import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { encodePNG } from "../../src/export/png";
import { expandChestTemplates } from "../../src/export/chestTemplates";

it("matches the current quest book export byte for byte", async () => {
  const { lang, skin } = context();
  const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const { bytes } = await buildPack({
    config: loadSampleConfig(), lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Inspector parity", version: [1, 0, 0], bpHeader: id(1), bpData: id(2), bpScript: id(3), rpHeader: id(4), rpModule: id(5) },
  });
  // Export includes BTB toast protocol (CUSTOMHUD:tzgq_toast:, 71-char slots, tzgq.toast.q<id>, <=64-char icons, customhud:busy, global override latch, addon metadata).
  expect(createHash("sha256").update(bytes).digest("hex")).toMatchInlineSnapshot(`"5b2e4ccebfa7c849cdfb86a327d38fe4013888d864cd5bdddfa9462353ae81fa"`);
});

it("matches the export with Release art and packs only referenced icons", async () => {
  const { lang, skin } = context();
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].icon = "minecraft:oak_log";
  config.campaigns[0].quests[0].conditions = [{ id: "hunt", type: "kill", entityId: "minecraft:zombie", count: 1 }];
  config.campaigns[0].chapters[0].icon = "minecraft:oak_log";
  const pixels = new Uint8Array(64 * 64 * 4).fill(255);
  const icon = encodePNG(pixels, 64, 64);
  const stem = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const input = {
    config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Inspector parity", version: [1, 0, 0] as [number, number, number],
      bpHeader: stem(1), bpData: stem(2), bpScript: stem(3), rpHeader: stem(4), rpModule: stem(5) },
    releaseIcons: new Map(["minecraft:oak_log", "minecraft:torch", "minecraft:oak_planks", "entity:minecraft:zombie", "minecraft:unused_test_icon"].map(key => [key, icon])),
  };
  const result = await buildPack(input);
  expect(createHash("sha256").update(result.bytes).digest("hex")).toMatchInlineSnapshot(`"8f9320a528a8c09e8761f48de0cd2dff58cf9a096e12dd19289f1acc200d9804"`);
  expect(result.iconStats).toEqual({ count: 4, bytes: icon.byteLength * 4 });
  const { files } = await buildPackFiles(input, true);
  const root = "Quests_RP/textures/tzgq/icons/";
  expect(files.get(root + "oak_log.png")).toEqual(icon);
  expect(files.get(root + "torch.png")).toEqual(icon);
  expect(files.get(root + "oak_planks.png")).toEqual(icon);
  expect(files.get(root + "entity_zombie.png")).toEqual(icon);
  expect(files.has(root + "unused_test_icon.png")).toBe(false);
  const controls = expandChestTemplates(JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"))));
  for (const [group, texture] of [["page", "oak_log"], ["detail", "torch"], ["detail", "oak_planks"], ["detail", "entity_zombie"], ["modal", "oak_log"]]) {
    const instances = controls.tzgq_quest_book.controls[0].tzgq_data.controls
      .filter((entry: object) => Object.keys(entry)[0].startsWith(`tzgq_${group}_`));
    expect(JSON.stringify(instances)).toContain(`textures/tzgq/icons/${texture}`);
  }
});

it("uses vanilla target textures or a generic check when Release art is absent", async () => {
  const { questDetailUi } = await import("../../src/export/detailUi");
  const quest = loadSampleConfig().campaigns[0].quests[0];
  quest.conditions = [
    { id: "wood", type: "collect", itemId: "minecraft:oak_log", count: 1 },
    { id: "hunt", type: "kill", entityId: "minecraft:zombie", count: 1 },
    { id: "custom", type: "kill", entityId: "demo:unknown", count: 1 },
    { id: "visit", type: "reach_dimension", dimensionId: "minecraft:the_end" },
  ];
  const body = questDetailUi(quest, "test", 40).controls?.[1].body.controls ?? [];
  for (const [index, texture] of ["blocks/log_oak", "items/spawn_eggs/spawn_egg_zombie", "tzgq/detail_check_incomplete", "blocks/end_stone"].entries()) {
    const icon = body.find(row => row[`condition_icon_${index}`])?.[`condition_icon_${index}`];
    expect(icon).toMatchObject({ texture: "textures/" + texture, alpha: 0.6 });
  }
  expect(body.find(row => row.condition_done_0)?.condition_done_0).toMatchObject({ size: [9, 9], collection_index: 45 });
});
