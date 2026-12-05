import JSZip from "jszip";
import { expect, it } from "vitest";
import { readMainPack } from "../../src/editor/mainPack";
import { detailName } from "../../src/export/detailUi";

it("pairs nested behavior and resource packs and resolves names without executing scripts", async () => {
  const behavior = new JSZip();
  behavior.file("items/token.json", JSON.stringify({
    "minecraft:item": {
      description: { identifier: "demo:token" },
      components: { "minecraft:display_name": { value: "item.demo:token" } },
    },
  }));
  behavior.file("blocks/block.json", JSON.stringify({
    "minecraft:block": { description: { identifier: "demo:block" } },
  }));
  behavior.file("scripts/main.js", "throw new Error('This script must never run');");
  const resources = new JSZip();
  resources.file("texts/zh_CN.lang", "\uFEFFitem.demo:token=§6试炼令\r\ntile.demo:block.name=灵石块\n");
  resources.file("texts/en_US.lang", "item.demo:token=Trial Token\n");
  const addon = new JSZip();
  addon.file("behavior.mcpack", await behavior.generateAsync({ type: "uint8array" }));
  addon.file("resources.mcpack", await resources.generateAsync({ type: "uint8array" }));
  const names = await readMainPack(await addon.generateAsync({ type: "uint8array" }));
  expect(names).toEqual({
    "demo:token": { zh_CN: "试炼令", en_US: "Trial Token" },
    "demo:block": { zh_CN: "灵石块" },
  });
  expect(detailName("demo:token", "item", names)).toEqual(["Trial Token", "试炼令"]);
  expect(detailName("demo:block", "collect", names)).toEqual(["灵石块", "灵石块"]);
});
