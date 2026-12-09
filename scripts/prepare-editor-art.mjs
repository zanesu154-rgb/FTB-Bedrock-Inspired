import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import JSZip from "jszip";
import { fillOfficialArt, withOfficialPack } from "./official-editor-art.mjs";
import entityAliases from "../src/editor/entityArtAliases.json" with { type: "json" };

const release = "https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired/releases/download/Sample";
// Keep structures.zip for a future “find structure” condition.
const folders = ["blocks", "items", "entities"];
export async function prepareEditorArt(output, archives = [], log = console.log, official = false) {
  const index = { sources: {} };
  const coverage = {};

  for (const [i, folder] of folders.entries()) {
    const bytes = archives[i] ? await readFile(archives[i]) : await fetch(`${release}/${folder}.zip`).then(response => {
      if (!response.ok) throw new Error(`${folder}.zip: HTTP ${response.status}`);
      return response.arrayBuffer();
    });
    const zip = await JSZip.loadAsync(bytes);
    const isEntity = folder === "entities";
    const skipped = [];
    const images = Object.values(zip.files).flatMap(entry => {
      if (entry.dir) return [];
      // entities.zip also carries full-size PNG renders in entities/png/ (preferred over the WebP copies).
      const match = /^([^/]+)\/(?:(png)\/)?([^/]+)$/.exec(entry.name);
      if (match?.[2] && !isEntity) {
        skipped.push({ file: entry.name, reason: "unsupported name or format" });
        return [];
      }
      const filename = match?.[3] ?? "";
      const format = /\.([a-z]+)$/i.exec(filename)?.[1].toLowerCase() ?? "";
      const accepted = isEntity ? ["png", "webp"].includes(format) : !format || format === "png";
      const rawId = format ? filename.slice(0, -format.length - 1) : filename;
      const id = isEntity ? rawId.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[\s-]+/g, "_").toLowerCase() : rawId;
      if (match?.[1] !== folder || !accepted || !/^[a-z0-9_]+$/.test(id)) {
        skipped.push({ file: entry.name, reason: "unsupported name or format" });
        return [];
      }
      return [{ entry, id, format }];
    }).sort((a, b) => Number(b.format === "png") - Number(a.format === "png") || a.entry.name.localeCompare(b.entry.name));
    await mkdir(join(output, folder), { recursive: true });
    const written = new Set();
    for (const { entry, id, format } of images) {
      if (written.has(id)) {
        skipped.push({ file: entry.name, reason: `duplicate ID ${id}` });
        continue;
      }
      let image = await entry.async("nodebuffer");
      const sized = format === "png" && image.length >= 24 && image.readUInt32BE(16) === 64 && image.readUInt32BE(20) === 64;
      if (isEntity && !sized) {
        const converter = fileURLToPath(new URL("./resize-editor-entity.py", import.meta.url));
        const scratch = await mkdtemp(join(tmpdir(), "tzgq-entity-"));
        try {
          const source = join(scratch, "entity." + format);
          const target = join(scratch, "entity.png");
          await writeFile(source, image);
          const result = spawnSync("python3", [converter, source, target], { timeout: 15000, stdio: "inherit" });
          if (result.error || result.status !== 0) throw new Error(`Cannot convert ${entry.name}: ${result.error ?? result.status}`);
          image = await readFile(target);
        } finally {
          await rm(scratch, { recursive: true, force: true });
        }
      }
      if (image.length < 24 || image.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
          image.readUInt32BE(16) !== 64 || image.readUInt32BE(20) !== 64) {
        skipped.push({ file: entry.name, reason: "expected a 64×64 PNG" });
        continue;
      }
      await writeFile(join(output, folder, id + ".png"), image);
      written.add(id);
      index.sources[`${folder}/${id}`] = "release";
    }
    if (!written.size) throw new Error(`No usable images in ${folder}.zip`);
    index[folder] = [...written].sort();
    coverage[folder] = { included: written.size, skipped: skipped.length, entries: skipped.sort((a, b) => a.file.localeCompare(b.file)) };
    if (isEntity) {
      index.entityAliases = Object.fromEntries(Object.entries(entityAliases).filter(([id, variant]) => !written.has(id) && written.has(variant)));
      for (const id of ["villager_v2", "zombie_villager_v2"]) {
        const base = entityAliases[id];
        if (written.has(base) || index.entityAliases[base]) index.entityAliases[id] = base;
      }
      const common = ["zombie", "skeleton", "creeper", "spider", "enderman", "cow", "pig", "chicken", "sheep", "villager", "iron_golem"];
      const missing = common.filter(id => !written.has(id) && !index.entityAliases[id] && !written.has(id + "_adult"));
      log("Common kill targets without artwork:", missing.length ? missing.join(", ") : "none");
    }
  }
  const blocks = new Set(index.blocks);
  const duplicates = index.items.filter(id => blocks.has(id));
  if (duplicates.length) {
    index.items = index.items.filter(id => !blocks.has(id));
    for (const id of duplicates) {
      delete index.sources[`items/${id}`];
      await rm(join(output, "items", id + ".png"), { force: true });
    }
  }
  log("Duplicate Release item/block IDs removed:", duplicates.length);
  if (official !== false) {
    try {
      const report = await withOfficialPack(typeof official === "string" ? official : undefined,
        resourcePack => fillOfficialArt(resourcePack, output, index));
      log("Artwork coverage by source:", JSON.stringify(report, null, 2));
    } catch (error) {
      log("Warning: Mojang artwork fallback unavailable:", error instanceof Error ? error.message : String(error));
    }
  }
  await writeFile(join(output, "index.json"), JSON.stringify(index));

  log("Release artwork coverage:", JSON.stringify(coverage, null, 2));
  return { index, coverage };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [output = "dist/editor-art", ...archives] = process.argv.slice(2);
  await prepareEditorArt(output, archives, console.log, process.env.TZGQ_OFFICIAL_RESOURCE_PACK || true);
}
