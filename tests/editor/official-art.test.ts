import { languagePaths } from "../../scripts/name-shards";
import { mkdir, mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { encodePNG } from "../../src/export/png";

// @ts-expect-error The deployment script is an ES module without declarations.
import { fillOfficialArt } from "../../scripts/official-editor-art.mjs";

it("matches reordered and aliased texture keys, shares egg artwork, and reports unresolved textures", async () => {
  const root = await mkdtemp(join(tmpdir(), "btb-art-test-"));
  const resourcePack = join(root, "resource_pack");
  const output = join(root, "output");
  const pixel = encodePNG(Uint8Array.of(20, 30, 40, 255), 1, 1);
  async function put(path: string, value: unknown) {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, value instanceof Uint8Array || typeof value === "string" ? value : JSON.stringify(value));
  }
  const itemIds = ["empty_map", "magenta_bundle", "glow_frame", "frame", "pig_spawn_egg", "cow_spawn_egg", "unmatched", "missing", "disc_press", "experience_bottle"];
  const data = (ids: string[]) => ({ data_items: ids.map(id => ({ name: `minecraft:${id}` })) });
  try {
    await Promise.all([
      put("metadata/vanilladata_modules/mojang-items.json", data(itemIds)),
      put("metadata/vanilladata_modules/mojang-blocks.json", data([])),
      put("metadata/vanilladata_modules/mojang-entities.json", data(["pig", "cow", "xp_bottle", "dragon_fireball"])),
      ...languagePaths.map(path => put("resource_pack/" + path, "entity.cow.name=fixture-" + path)),
      put("resource_pack/textures/terrain_texture.json", {}),
      put("resource_pack/blocks.json", {}),
      put("resource_pack/textures/item_texture.json", { texture_data: {
        map_empty: { textures: "textures/items/example_map" },
        bundle_magenta: { textures: "textures/items/example_bundle" },
        glow_item_frame: { textures: "textures/items/example_frame" },
        item_frame: { textures: "textures/items/example_frame" },
      } }),
      ...["example_map", "example_bundle", "example_frame", "spawn_eggs/cow", "experience_bottle"].map(name => put(`resource_pack/textures/items/${name}.png`, pixel)),
      put("resource_pack/textures/items/unmatched.png", "invalid"),
      put("resource_pack/textures/entity/projectiles/dragon_fireball.png", pixel),
      put("resource_pack/entity/different_filename.json", { "minecraft:client_entity": { description: {
        identifier: "minecraft:pig", spawn_egg: { base_color: "#aa5577", overlay_color: "#332211" },
      } } }),
    ]);
    const index = { blocks: [], items: [], entities: [], sources: {}, entityAliases: {} };
    const report = await fillOfficialArt(resourcePack, output, index);
    const names = JSON.parse(await readFile(join(output, "names/ja_JP.json"), "utf8"));
    expect(names.names["entity/minecraft:cow"]).toBe("fixture-texts/ja_JP.lang");
    expect(names.source).toBe("official");
    expect(index.items).toEqual(["cow_spawn_egg", "empty_map", "experience_bottle", "frame", "glow_frame", "magenta_bundle", "pig_spawn_egg"]);
    expect(index).toMatchObject({ texturePaths: {
      "minecraft:empty_map": "textures/items/example_map",
      "minecraft:glow_frame": "textures/items/example_frame",
    } });
    expect(index.entities).toEqual(["cow", "dragon_fireball", "pig"]);
    expect(index.sources).toHaveProperty(["entities/dragon_fireball"], "official-flat");
    expect(report.technicalMissing).toEqual([{ id: "item/minecraft:disc_press", candidates: [] }]);
    expect(index.sources).toMatchObject({ "items/pig_spawn_egg": "spawn-egg", "items/cow_spawn_egg": "spawn-egg",
      "entities/pig": "spawn-egg", "entities/cow": "spawn-egg" });
    expect(report.missingNoTexture).toEqual(["item/minecraft:missing"]);
    expect(report.missingUnmatched).toEqual([{ id: "item/minecraft:unmatched",
      candidates: ["textures/items/unmatched", "textures/items/unmatched.png"] }]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
