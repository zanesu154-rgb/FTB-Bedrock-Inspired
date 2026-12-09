import { expect, it, vi } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { releaseIcon, releaseItemIcons, type ReleaseArt } from "../../src/editor/releaseArt";
import itemArtVariants from "../../src/editor/itemArtVariants.json";
import { MAX_SEQUENCE_FRAMES } from "../../src/export/iconSequence";

const colors = itemArtVariants.banner;
const art: ReleaseArt = { blocks: new Set([...colors, "banner"]), items: new Set() };

it("cycles a banner through the 16 colors, white first", () => {
  expect(colors).toHaveLength(16);
  expect(colors.length).toBeLessThanOrEqual(MAX_SEQUENCE_FRAMES);
  const frames = releaseItemIcons(art, "minecraft:banner");
  expect(frames).toHaveLength(16);
  expect(frames[0]).toMatch(/editor-art\/blocks\/white_banner\.png$/);
  expect(frames[14]).toMatch(/red_banner\.png$/);
  // The still icon is the first frame, so the animated icon hooks recognize it.
  expect(releaseIcon(art, "minecraft:banner")).toBe(frames[0]);
  // A single color is still its own picture.
  expect(releaseIcon(art, "minecraft:red_banner")).toMatch(/red_banner\.png$/);
  expect(releaseItemIcons(art, "minecraft:red_banner")).toEqual([]);
});

it("falls back to the plain banner art when the colors are missing", () => {
  const plain: ReleaseArt = { blocks: new Set(["banner"]), items: new Set() };
  expect(releaseItemIcons(plain, "minecraft:banner")).toEqual([]);
  expect(releaseIcon(plain, "minecraft:banner")).toMatch(/blocks\/banner\.png$/);
});

it("loads the 16 banner colors and packs one strip for the node and the reward", async () => {
  vi.resetModules();
  const png = encodePNG(new Uint8Array(64 * 64 * 4), 64, 64);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("index.json")
    ? Response.json({ blocks: [...colors, "banner"], items: [], entities: [] })
    : new Response(Uint8Array.from(png))));
  try {
    const { loadPackReleaseIcons } = await import("../../src/editor/releaseArt");
    const config = loadSampleConfig();
    const task = config.campaigns[0].quests[0];
    task.icon = "minecraft:banner";
    task.rewards = [{ id: "flag", type: "item", itemId: "minecraft:banner", count: 1 }];
    const { icons, iconSequences } = await loadPackReleaseIcons(config);
    expect(iconSequences.get("minecraft:banner")).toHaveLength(16);
    const pack = await buildPackFiles({ config, ...context(), identity: newIdentity(),
      loadFrame: loadPublicFrame, template: loadTemplate(), releaseIcons: icons, releaseIconSequences: iconSequences });
    const strip = "textures/tzgq/strips/banner";
    expect(pack.files.has(`Quests_RP/${strip}.png`)).toBe(true);
    expect(new TextDecoder().decode(pack.files.get("Quests_RP/ui/chest_screen.json")).split(strip).length).toBeGreaterThanOrEqual(3);
  } finally {
    vi.unstubAllGlobals();
  }
});
