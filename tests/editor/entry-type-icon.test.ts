import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { conditionChoices, rewardChoices } from "../../src/editor/forms/EntryCards";
import { entryTypeIconUrl } from "../../src/editor/forms/EntryTypeIcon";

const choices = [...Object.entries(conditionChoices), ...Object.entries(rewardChoices)];

const releaseOnlyTypes = new Set(["build_structure", "active_multiblock", "nearby_energy", "enchanted_item", "breed", "tame", "enter_structure", "reach_height", "reach_area", "has_tag", "scoreboard", "script_event", "command", "loot_table"]);

it.each(choices)("resolves an existing bundled image for %s", (type, [source]) => {
  const url = entryTypeIconUrl(source);
  if (releaseOnlyTypes.has(type) && url === null) return;
  expect(url).toMatch(/\.png$/);
  const asset = url!.match(/\/skin\/.+$/)?.[0];
  expect(asset && existsSync(`public${asset}`)).toBe(true);
});

it("prefers Release block and item art and keeps the original Bedrock UI checkmark", () => {
  const art = {
    blocks: new Set(["oak_planks", "netherrack", "grass_block", "command_block", "chest", "brick_block", "blast_furnace"]),
    items: new Set(["wheat", "bone", "iron_sword", "coal", "emerald", "ender_pearl", "elytra", "redstone", "compass", "name_tag", "oak_sign", "experience_bottle", "enchanted_book"]),
  };
  for (const [type, [source]] of choices) {
    const url = entryTypeIconUrl(source, art);
    if (type === "checkmark") expect(url).toMatch(/skin\/vanilla\/realms_slot_check.png$/);
    else if (source.startsWith("textures/ui/")) expect(url).toMatch(new RegExp(`skin/vanilla/${source.split("/").at(-1)}\\.png$`));
    else {
      const id = source.split(":")[1];
      expect(url).toMatch(new RegExp(`/editor-art/${art.blocks.has(id) ? "blocks" : "items"}/${id}\\.png$`));
    }
  }
});
