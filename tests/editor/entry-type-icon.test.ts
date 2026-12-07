import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { conditionChoices, rewardChoices } from "../../src/editor/forms/EntryCards";
import { entryTypeIconUrl } from "../../src/editor/forms/EntryTypeIcon";

const choices = [...Object.entries(conditionChoices), ...Object.entries(rewardChoices)];

it.each(choices)("resolves an existing bundled image for %s", (_type, [source]) => {
  const url = entryTypeIconUrl(source);
  expect(url).toMatch(/\.png$/);
  const asset = url!.match(/\/skin\/.+$/)?.[0];
  expect(asset && existsSync(`public${asset}`)).toBe(true);
});

it("prefers Release block and item art and keeps the original Bedrock UI checkmark", () => {
  const art = {
    blocks: new Set(["oak_planks", "netherrack", "grass_block"]),
    items: new Set(["iron_sword", "coal", "emerald", "ender_pearl", "experience_bottle"]),
  };
  for (const [type, [source]] of choices) {
    const url = entryTypeIconUrl(source, art);
    if (type === "checkmark") expect(url).toMatch(/skin\/vanilla\/realms_slot_check.png$/);
    else {
      const id = source.split(":")[1];
      expect(url).toMatch(new RegExp(`/editor-art/${art.blocks.has(id) ? "blocks" : "items"}/${id}\\.png$`));
    }
  }
});
