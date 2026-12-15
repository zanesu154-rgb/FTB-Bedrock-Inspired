import { describe, expect, it } from "vitest";
import { editorArtwork, timeArt, type ReleaseArt } from "../../src/editor/releaseArt";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { selfCheck } from "../../src/export/selfCheck";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate, minimal, withLang } from "../helpers";

const png = encodePNG(new Uint8Array(16 * 16 * 4).fill(255), 16, 16);

const clockArt: ReleaseArt = {
  blocks: new Set(),
  items: new Set(["clock", "clock_32"]),
  sources: { "items/clock": "release", "items/clock_32": "release" },
};

describe("when export", () => {
  it("registers time:day and time:night as the Release clock frames", () => {
    expect(timeArt(clockArt, "day")).toContain("editor-art/items/clock.png");
    expect(timeArt(clockArt, "night")).toContain("editor-art/items/clock_32.png");
    expect(editorArtwork("time:day", {}, clockArt)).toContain("editor-art/items/clock.png");
    expect(editorArtwork("time:night", {}, clockArt)).toContain("editor-art/items/clock_32.png");
    expect(editorArtwork("time:day", {}, clockArt)).not.toContain("clock_item");
  });

  it("keeps a project without when free of when fields and time icons", async () => {
    const { lang, skin } = context();
    const { files, chestUi } = await buildPackFiles({
      config: loadSampleConfig(), lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity(),
    }, true);
    const config = new TextDecoder().decode(files.get("Quests_BP/scripts/config/quests_config.js"));
    const chest = JSON.stringify(chestUi);
    expect(config).not.toContain('"when"');
    expect(chest).not.toContain("time_day");
    expect(chest).not.toContain("time_night");
    expect(files.has("Quests_RP/textures/tzgq/time_day.png")).toBe(false);
    expect(files.has("Quests_RP/textures/tzgq/time_night.png")).toBe(false);
  });

  it("copies the clock frames only when used and fails closed when they are missing", async () => {
    const config = minimal();
    config.campaigns[0].quests[0].conditions = [
      { id: "day", type: "kill", entityId: "minecraft:zombie", count: 1, when: { time: "day" } },
      { id: "night", type: "break_block", blockId: "minecraft:stone", count: 1, when: { time: "night" } },
    ];
    const input = {
      config, ...withLang(config), template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity(),
      releaseIcons: new Map([["minecraft:clock", png], ["minecraft:clock_32", png]]),
    };
    const packed = await buildPackFiles(input, true);
    expect(packed.files.get("Quests_RP/textures/tzgq/time_day.png")).toEqual(png);
    expect(packed.files.get("Quests_RP/textures/tzgq/time_night.png")).toEqual(png);
    const chest = JSON.stringify(packed.chestUi);
    expect(chest).toContain("textures/tzgq/time_day");
    expect(chest).toContain("textures/tzgq/time_night");

    const missing = await buildPackFiles({ ...input, releaseIcons: new Map(), releaseArtFailed: true }, true);
    expect(missing.files.has("Quests_RP/textures/tzgq/time_day.png")).toBe(false);
    expect(missing.files.has("Quests_RP/textures/tzgq/time_night.png")).toBe(false);
    expect(JSON.stringify(missing.chestUi)).not.toContain("time_day");
    expect(JSON.stringify(missing.chestUi)).not.toContain("time_night");

    await expect(buildPackFiles({
      ...input, releaseIcons: new Map(), releaseArt: { items: new Set<string>() },
    }, true)).rejects.toThrow("缺少白天闹钟图 editor-art/items/clock.png");

    // The self-check reads chest_screen.json, which only a real export writes.
    const exported = await buildPackFiles(input);
    exported.files.delete("Quests_RP/textures/tzgq/time_night.png");
    expect(selfCheck(exported.files, [])).toContain("缺少昼夜图标 textures/tzgq/time_night.png");
  });
});
