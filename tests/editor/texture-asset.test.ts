import { expect, it } from "vitest";
import { cubeIcon, decodeTexture, flatIcon } from "../../src/editor/textureAsset";
import { atlasTexture, blockFaces } from "../../src/editor/textureAtlas";

it("keeps pixels sharp and shades cube faces separately", () => {
  const pixel = { width: 1, height: 1, rgba: Uint8Array.of(200, 100, 50, 255) };
  const flat = decodeTexture(flatIcon(pixel));
  expect(flat.rgba.slice(0, 4)).toEqual(pixel.rgba);
  const cube = decodeTexture(cubeIcon(pixel, pixel, pixel));
  const at = (x: number, y: number) => cube.rgba[(y * 64 + x) * 4];
  expect([at(32, 12), at(15, 32), at(49, 32)]).toEqual([200, 160, 120]);
  expect(cube.rgba[3]).toBe(0);
});

it("resolves named atlas entries and individual block faces", () => {
  const atlas = { texture_data: { faces: { textures: ["textures/blocks/a", { path: "textures/blocks/b" }] } } };
  expect(atlasTexture(atlas, "faces", 1)).toBe("textures/blocks/b");
  expect(blockFaces({ up: "top", north: "front", side: "side" })).toEqual({ top: "top", left: "front", right: "side" });
});
