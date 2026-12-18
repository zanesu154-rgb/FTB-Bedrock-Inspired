import { expect, it } from "vitest";
import { applyBookArt, bookVanillaTexture, generatePackIcon, validateBookPng } from "../../src/export/bookArt";
import { encodePNG } from "../../src/export/png";
import { decodeTexture } from "../../src/editor/textureAsset";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadTemplate, minimal } from "../helpers";

function png(side: number, height = side) {
  return encodePNG(new Uint8Array(side * height * 4), side, height);
}

it.each([["book", 16, 64, 64], ["pack", 64, 512, 256]] as const)(
  "accepts only square %s PNGs in the allowed pixel and byte range",
  (kind, min, max, kib) => {
    for (const side of [min, max]) expect(() => validateBookPng(png(side), kind)).not.toThrow();
    const valid = png(min);
    const oversized = new Uint8Array(kib * 1024 + 1);
    oversized.set(valid);
    const corrupt = valid.slice();
    corrupt[30] ^= 1;
    for (const bytes of [png(min - 1), png(max + 1), png(min, max), oversized, corrupt, valid.slice(0, 24), new Uint8Array(40)]) {
      expect(() => validateBookPng(bytes, kind)).toThrow();
    }
  },
);

it("scales nearest-neighbour to 96 px, blending alpha over the opaque 16 px border color", () => {
  const source = new Uint8Array(16 * 16 * 4);
  source.set([255, 0, 0, 255], 0);
  source.set([0, 255, 0, 128], 4);
  source.set([0, 0, 255, 255], source.length - 4);
  const { width, height, rgba } = decodeTexture(generatePackIcon(encodePNG(source, 16, 16)));
  expect([width, height]).toEqual([128, 128]);
  const bg = [43, 42, 39, 255];
  const expected = new Uint8Array(128 * 128 * 4);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const first = y >= 16 && y < 22;
    const color = first && x >= 16 && x < 22 ? [255, 0, 0, 255]
      : first && x >= 22 && x < 28 ? [21, 149, 19, 255]
      : x >= 106 && x < 112 && y >= 106 && y < 112 ? [0, 0, 255, 255] : bg;
    expected.set(color, (y * 128 + x) * 4);
  }
  expect(Buffer.from(expected).equals(rgba)).toBe(true);
});

it("uses native atlas paths for vanilla IDs, including non-obvious aliases", () => {
  expect(bookVanillaTexture("minecraft:book")).toBe("textures/items/book_normal");
  expect(bookVanillaTexture("minecraft:empty_map", { "minecraft:empty_map": "textures/items/map_empty" }))
    .toBe("textures/items/map_empty");
  expect(bookVanillaTexture("sample:book")).toBeUndefined();
});

it.each([undefined, "extra:gem"])("uses the default written book when artwork is not selected or stripped (%s)", async icon => {
  const config = minimal();
  config.bookItem = { icon, packIcon: { kind: "book" } };
  const template = loadTemplate();
  const files = new Map(template);
  const { lang, skin } = context();
  await applyBookArt(files, {
    template, config, identity: newIdentity(), lang, skin, loadFrame: loadPublicFrame,
    importedResources: { "extra:gem": { id: "extra:gem", kind: "item", names: {}, packs: [] } },
  });
  const expected = generatePackIcon(await loadPublicFrame("skin/vanilla/book_written.png"));
  expect([...files.keys()].filter(path => files.get(path) !== template.get(path)).sort())
    .toEqual(["Quests_BP/pack_icon.png", "Quests_RP/pack_icon.png"]);
  for (const folder of ["Quests_BP", "Quests_RP"]) {
    expect(Buffer.from(expected).equals(files.get(folder + "/pack_icon.png")!)).toBe(true);
  }
});
