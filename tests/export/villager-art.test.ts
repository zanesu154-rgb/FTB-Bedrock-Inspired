import { afterEach, expect, it, vi } from "vitest";
import variants from "../../src/editor/entityArtVariants.json";
import { releaseEntityIcon, releaseEntityIcons } from "../../src/editor/releaseArt";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const entities = [...Object.values(variants).flat(), "zombie_villager_blacksmith", "zombie_villager_priest"];

afterEach(() => vi.unstubAllGlobals());

it("resolves seven adult biome portraits in desert-first order", () => {
  const art = { items: new Set<string>(), blocks: new Set<string>(), entities: new Set(entities) };
  for (const [id, names] of Object.entries(variants)) {
    const urls = releaseEntityIcons(art, `minecraft:${id}`);
    expect(urls.map(url => url.split("/").at(-1))).toEqual(names.map(name => `${name}.png`));
    expect(releaseEntityIcon(art, `minecraft:${id}`)).toMatch(/_desert\.png$/);
  }
});

it("fetches all seven biome portraits in order and packs a shared strip (or single desert frame when disabled)", async () => {
  vi.resetModules();
  const png = encodePNG(new Uint8Array(64 * 64 * 4), 64, 64);
  const fetchArt = vi.fn(async (url: string) => url.endsWith("index.json")
    ? Response.json({ blocks: [], items: [], entities })
    : new Response(Uint8Array.from(png)));
  vi.stubGlobal("fetch", fetchArt);
  const { loadPackReleaseIcons } = await import("../../src/editor/releaseArt");
  const config = loadSampleConfig();
  const task = config.campaigns[0].quests[0];
  task.icon = "minecraft:villager_v2";
  task.conditions = [{ id: "hunt", type: "kill", entityId: "minecraft:villager_v2", count: 1 }];
  const { icons, iconSequences } = await loadPackReleaseIcons(config);
  expect(fetchArt.mock.calls.map(([url]) => url.split("/").at(-1))).toEqual([
    "index.json",
    ...variants.villager_v2.map(name => `${name}.png`),
  ]);
  expect(iconSequences.get("entity:minecraft:villager_v2")).toHaveLength(7);

  // Animated (default): packs one shared strip texture used by both node and kill objective.
  const animated = await buildPackFiles({ config, ...context(), identity: newIdentity(),
    loadFrame: loadPublicFrame, template: loadTemplate(), releaseIcons: icons, releaseIconSequences: iconSequences });
  expect(animated.iconStats.count).toBe(1);
  const stripPath = "textures/tzgq/strips/entity_villager_v2";
  expect(animated.files.has(`Quests_RP/${stripPath}.png`)).toBe(true);
  expect(new TextDecoder().decode(animated.files.get("Quests_RP/ui/chest_screen.json")).split(stripPath).length).toBeGreaterThanOrEqual(3);

  // Disabled: falls back to single desert portrait.
  const staticPack = await buildPackFiles({ config, ...context(), identity: newIdentity(),
    loadFrame: loadPublicFrame, template: loadTemplate(), releaseIcons: icons, releaseIconSequences: iconSequences, animateIconSequences: false });
  expect(staticPack.iconStats.count).toBe(1);
  const path = "textures/tzgq/icons/entity_villager_v2";
  expect(staticPack.files.get(`Quests_RP/${path}.png`)).toEqual(png);
  expect(new TextDecoder().decode(staticPack.files.get("Quests_RP/ui/chest_screen.json")).split(path).length).toBeGreaterThanOrEqual(3);
});
