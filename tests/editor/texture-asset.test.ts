import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { cubeIcon, decodeTexture, flatIcon } from "../../src/editor/textureAsset";
import { atlasTexture, blockFaces, isPartialBlock } from "../../src/editor/textureAtlas";

it("keeps pixels sharp and shades cube faces separately", () => {
  const pixel = { width: 1, height: 1, rgba: Uint8Array.of(200, 100, 50, 255) };
  const flat = decodeTexture(flatIcon(pixel));
  expect(flat.rgba.slice(0, 4)).toEqual(pixel.rgba);
  const cube = decodeTexture(cubeIcon(pixel, pixel, pixel));
  const at = (x: number, y: number) => cube.rgba[(y * 64 + x) * 4];
  expect([at(32, 12), at(15, 32), at(49, 32)]).toEqual([200, 160, 120]);
  expect(cube.rgba[3]).toBe(0);
  const painted = Array.from({ length: 64 * 64 }, (_, index) => index).filter(index => cube.rgba[index * 4 + 3]);
  expect([Math.min(...painted.map(index => index % 64)), Math.max(...painted.map(index => index % 64))]).toEqual([4, 59]);
  expect(createHash("sha256").update(cube.rgba).digest("hex")).toMatchInlineSnapshot(`"d008eefca4a6e1b3b9ed1283e0d3202f19113dcffc828be9b8115b1e73ffbd92"`);
});

it("resolves named atlas entries and individual block faces", () => {
  const atlas = { texture_data: { faces: { textures: ["textures/blocks/a", { path: "textures/blocks/b" }] } } };
  expect(atlasTexture(atlas, "faces", 1)).toBe("textures/blocks/b");
  expect(blockFaces({ up: "top", north: "front", side: "side" })).toEqual({ top: "top", left: "front", right: "side" });
});

it("uses flat fallbacks for special Bedrock block shapes", () => {
  for (const id of ["chipped_anvil", "oak_hanging_sign", "chain", "soul_lantern", "bell", "water_cauldron",
    "hopper", "brewing_stand", "grindstone", "lectern", "bed", "oak_door", "oak_trapdoor", "stone_stairs", "frame", "glow_item_frame"]) {
    expect(isPartialBlock(id), id).toBe(true);
  }
  expect(isPartialBlock("oak_planks")).toBe(false);
  for (const id of ["stone_double_slab", "sea_lantern", "jack_o_lantern", "chain_command_block"]) {
    expect(isPartialBlock(id), id).toBe(false);
  }
});
