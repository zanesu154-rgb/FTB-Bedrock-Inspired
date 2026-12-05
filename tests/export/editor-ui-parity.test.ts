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
  // Updated intentionally when starter-book settings and the chapter alert changed the pack.
  expect(createHash("sha256").update(bytes).digest("hex")).toMatchInlineSnapshot(`"c822f580376529239d21bd2f436ef46b9d646c9a899994fd165e3ed2cf1fec28"`);
});

it("matches the export with Release art and packs only referenced icons", async () => {
  const { lang, skin } = context();
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].icon = "minecraft:oak_log";
  config.campaigns[0].chapters[0].icon = "minecraft:oak_log";
  const pixels = new Uint8Array(64 * 64 * 4).fill(255);
  const icon = encodePNG(pixels, 64, 64);
  const stem = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const input = {
    config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Inspector parity", version: [1, 0, 0] as [number, number, number],
      bpHeader: stem(1), bpData: stem(2), bpScript: stem(3), rpHeader: stem(4), rpModule: stem(5) },
    releaseIcons: new Map(["oak_log", "torch", "unused_test_icon"].map(key => [`minecraft:${key}`, icon])),
  };
  const result = await buildPack(input);
  expect(createHash("sha256").update(result.bytes).digest("hex")).toMatchInlineSnapshot(`"a0ead519299d17498f335d6f202ef7e9fde3ae39db30f2eae087b40388fed1b4"`);
  expect(result.iconStats).toEqual({ count: 2, bytes: icon.byteLength * 2 });
  const { files } = await buildPackFiles(input, true);
  const root = "Quests_RP/textures/tzgq/icons/";
  expect(files.get(root + "oak_log.png")).toEqual(icon);
  expect(files.get(root + "torch.png")).toEqual(icon);
  expect(files.has(root + "unused_test_icon.png")).toBe(false);
  const controls = expandChestTemplates(JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"))));
  for (const [group, texture] of [["page", "oak_log"], ["detail", "torch"], ["modal", "oak_log"]]) {
    const instances = controls.tzgq_quest_book.controls[0].tzgq_data.controls
      .filter((entry: object) => Object.keys(entry)[0].startsWith(`tzgq_${group}_`));
    expect(JSON.stringify(instances)).toContain(`textures/tzgq/icons/${texture}`);
  }
});
