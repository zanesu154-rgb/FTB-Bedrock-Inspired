import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { cubeIcon, decodeTexture, flatIcon } from "../../src/editor/textureAsset";
import { atlasTexture, blockFaces, isPartialBlock } from "../../src/editor/textureAtlas";

import { blockGeometryIcon, defaultBlockVisual } from "../../src/editor/blockGeometry";
import { opaqueBox } from "../../src/editor/stationSource";

it("draws a full block of an addon as tall as the cubes of the game", async () => {
  const pixel = { width: 16, height: 16, rgba: new Uint8Array(16 * 16 * 4).fill(255) };
  const model = { description: { texture_width: 16, texture_height: 16 }, bones: [{ name: "block", cubes: [{ origin: [-8, 0, -8], size: [16, 16, 16],
    uv: Object.fromEntries(["north", "south", "east", "west", "up", "down"].map(side => [side, { uv: [0, 0], uv_size: [16, 16] }])) }] }] };
  const visual = defaultBlockVisual({}, { "minecraft:material_instances": { "*": { texture: "a" } } });
  const extent = (bytes: Uint8Array) => {
    const box = opaqueBox([decodeTexture(bytes)])!;
    return [box.width, box.height];
  };
  const [width, height] = extent((await blockGeometryIcon(model, visual, async () => pixel))!);
  const [cubeWidth, cubeHeight] = extent(cubeIcon(pixel, pixel, pixel));
  expect(Math.abs(width - cubeWidth)).toBeLessThanOrEqual(1);
  expect(Math.abs(height - cubeHeight)).toBeLessThanOrEqual(1);
  expect(height).toBeGreaterThan(width);
});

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
