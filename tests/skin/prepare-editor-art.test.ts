import { prepareEditorArt } from "../../scripts/prepare-editor-art.mjs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { encodePNG } from "../../src/export/png";

it("recognizes extensionless PNGs, reports skipped files, and indexes entity aliases", async () => {
  const root = await mkdtemp(join(tmpdir(), "btb-art-"));
  const png = encodePNG(new Uint8Array(64 ** 2 * 4), 64, 64);
  try {
    const archives = await Promise.all([
      ["blocks", "blocks/stone", "blocks/invalid"],
      ["items", "items/sniffer_egg", "items/egg (2).png"],
      ["entities", "entities/Skeleton Right-Handed.PNG"],
    ].map(async ([folder, image, skip]) => {
      const zip = new JSZip();
      zip.file(image, png);
      if (skip) zip.file(skip, "not an image");
      const path = join(root, folder + ".zip");
      await writeFile(path, await zip.generateAsync({ type: "nodebuffer" }));
      return path;
    }));
    const output = join(root, "out");
    const messages: string[] = [];
    await prepareEditorArt(output, archives, (...parts) => messages.push(parts.join(" ")), join(root, "unavailable-resource-pack"));
    const report = messages.join("\n");
    expect(report).toContain("Warning: Mojang artwork fallback unavailable");
    expect(report).toContain("blocks/invalid");
    expect(report).toContain("items/egg (2).png");
    expect(report).toContain("Common kill targets without artwork:");
    expect(JSON.parse(await readFile(join(output, "index.json"), "utf8"))).toMatchObject({
      blocks: ["stone"], items: ["sniffer_egg"], entities: ["skeleton_right_handed"],
      entityAliases: { skeleton: "skeleton_right_handed" },
      sources: { "blocks/stone": "release", "items/sniffer_egg": "release", "entities/skeleton_right_handed": "release" },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("reads full-size entity PNGs from entities/png/ and scales them to 64×64", async () => {
  const root = await mkdtemp(join(tmpdir(), "btb-art-"));
  const png = encodePNG(new Uint8Array(64 ** 2 * 4), 64, 64);
  const large = encodePNG(new Uint8Array(200 * 120 * 4).fill(255), 200, 120);
  try {
    const archives = await Promise.all([
      ["blocks", { "blocks/stone": png }],
      ["items", { "items/apple": png }],
      ["entities", { "entities/png/frostbite.png": large, "entities/Frostbite.webp": "duplicate", "blocks/png/stone.png": png }],
    ].map(async ([folder, files]) => {
      const zip = new JSZip();
      for (const [name, data] of Object.entries(files)) zip.file(name, data);
      const path = join(root, folder + ".zip");
      await writeFile(path, await zip.generateAsync({ type: "nodebuffer" }));
      return path;
    }));
    const output = join(root, "out");
    await prepareEditorArt(output, archives, () => {}, join(root, "unavailable-resource-pack"));
    const image = await readFile(join(output, "entities", "frostbite.png"));
    expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([64, 64]);
    expect(JSON.parse(await readFile(join(output, "index.json"), "utf8")).entities).toEqual(["frostbite"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("files renamed Release art under Bedrock IDs and turns every stair the same way", async () => {
  const root = await mkdtemp(join(tmpdir(), "btb-art-"));
  const png = encodePNG(new Uint8Array(64 ** 2 * 4), 64, 64);
  // A stair silhouette whose tall half is on the right: top-right quarter and full bottom half.
  const stair = new Uint8Array(64 ** 2 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    if (y >= 32 || x >= 32) stair[(y * 64 + x) * 4 + 3] = 255;
  }
  const rightStair = encodePNG(stair, 64, 64);
  const red = encodePNG(new Uint8Array(64 ** 2 * 4).map((_, i) => i % 4 === 0 || i % 4 === 3 ? 255 : 0), 64, 64);
  try {
    const archives = await Promise.all([
      ["blocks", { "blocks/stone_stairs": png, "blocks/cobblestone_stairs": red, "blocks/white_wool_stairs": rightStair }],
      ["items", { "items/bundle.png": png, "items/bundle_filled.png": red, "items/blue_bundle.png": png }],
      ["entities", { "entities/Zombie.png": png }],
    ].map(async ([folder, files]) => {
      const zip = new JSZip();
      for (const [name, data] of Object.entries(files)) zip.file(name, data);
      const path = join(root, folder + ".zip");
      await writeFile(path, await zip.generateAsync({ type: "nodebuffer" }));
      return path;
    }));
    const output = join(root, "out");
    await prepareEditorArt(output, archives, () => {}, join(root, "unavailable-resource-pack"));
    const index = JSON.parse(await readFile(join(output, "index.json"), "utf8"));
    expect(index.blocks).toEqual(expect.arrayContaining(["normal_stone_stairs", "stone_stairs"]));
    // Bedrock stone_stairs are cobblestone stairs; the Java stone stairs render moves to normal_stone_stairs.
    expect(await readFile(join(output, "blocks", "stone_stairs.png"))).toEqual(Buffer.from(red));
    expect(await readFile(join(output, "blocks", "normal_stone_stairs.png"))).toEqual(Buffer.from(png));
    expect(await readFile(join(output, "blocks", "white_wool_stairs.png"))).not.toEqual(Buffer.from(rightStair));
    // The archive's filled sprite matches the current Bedrock bundle item.
    expect(await readFile(join(output, "items", "bundle.png"))).toEqual(Buffer.from(red));
    expect(await readFile(join(output, "items", "blue_bundle.png"))).toEqual(Buffer.from(png));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
