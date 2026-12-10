import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildPack } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadSampleConfig, loadTemplate, loadPublicFrame } from "../helpers";

describe("mcaddon", () => {
  it("builds two byte-identical packs and includes generated edge pngs", async () => {
    const input = {
      config: loadSampleConfig(),
      lang: context().lang,
      identity: newIdentity("Graph Quests"),
      skin: context().skin,
      template: loadTemplate(), loadFrame: loadPublicFrame,
      confirmOverLimit: false,
    };
    const first = await buildPack(input);
    const second = await buildPack(input);
    expect(Buffer.from(first.bytes).equals(Buffer.from(second.bytes))).toBe(true);
    const zip = await JSZip.loadAsync(first.bytes);
    const names = Object.keys(zip.files).sort();
    expect(names.some((name) => name.startsWith("Quests_BP/"))).toBe(true);
    expect(names.some((name) => name.startsWith("Quests_RP/"))).toBe(true);
    expect(names.every((name) => name.startsWith("Quests_BP/") || name.startsWith("Quests_RP/"))).toBe(true);
    for (const pack of ["Quests_BP", "Quests_RP"]) {
      const path = `${pack}/pack_icon.png`;
      const icon = await zip.file(path)!.async("nodebuffer");
      expect(icon.equals(input.template.get(path)!)).toBe(true);
    }
    const edge = names.find((name) => name.includes("/textures/tzgq/edge_") && name.endsWith(".png"));
    expect(edge).toBeTruthy();
    const bytes = await zip.file(edge!)!.async("uint8array");
    expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(names.some((name) => name.includes("arrow_1"))).toBe(false);
    expect(names.some((name) => name.includes("book_written"))).toBe(false);
    const atlas = JSON.parse(await zip.file("Quests_RP/textures/item_texture.json")!.async("string"));
    expect(atlas.texture_data.tzgq_quest_book.textures).toBe("textures/items/book_written");
    expect(names.some((name) => name.endsWith("/quests_background.png"))).toBe(false);
    const script = await zip.file("Quests_BP/scripts/main.js")!.async("string");
    expect(script).toContain("tzgq:open_book");
  });
});
