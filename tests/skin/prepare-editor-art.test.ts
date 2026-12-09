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
