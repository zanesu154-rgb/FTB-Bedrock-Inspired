import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";

const [output = "dist/editor-art", ...archives] = process.argv.slice(2);
const release = "https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired/releases/download/Sample";
// Keep structures.zip for a future “find structure” condition.
const folders = ["blocks", "items", "entities"];
const index = {};

for (const [i, folder] of folders.entries()) {
  const bytes = archives[i] ? await readFile(archives[i]) : await fetch(`${release}/${folder}.zip`).then(response => {
    if (!response.ok) throw new Error(`${folder}.zip: HTTP ${response.status}`);
    return response.arrayBuffer();
  });
  const zip = await JSZip.loadAsync(bytes);
  const isEntity = folder === "entities";
  const pattern = isEntity ? /^entities\/([a-z0-9_]+)\.(png|webp)$/i : new RegExp(`^${folder}/([a-z0-9_]+)\\.(png)$`);
  const images = Object.values(zip.files).flatMap(entry => {
    const match = !entry.dir && pattern.exec(entry.name);
    return match ? [{ entry, id: match[1].toLowerCase(), format: match[2].toLowerCase() }] : [];
  }).sort((a, b) => Number(a.format !== "png") - Number(b.format !== "png") || a.entry.name.localeCompare(b.entry.name));
  if (!images.length) throw new Error(`No images in ${folder}.zip`);
  await mkdir(join(output, folder), { recursive: true });
  const written = new Set();
  for (const { entry, id, format } of images) {
    if (written.has(id)) continue;
    let image = await entry.async("nodebuffer");
    if (format === "webp") {
      const converter = fileURLToPath(new URL("./resize-editor-entity.py", import.meta.url));
      const scratch = await mkdtemp(join(tmpdir(), "tzgq-entity-"));
      try {
        const source = join(scratch, "entity.webp");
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
      throw new Error(`Expected a 64×64 PNG: ${entry.name}`);
    }
    await writeFile(join(output, folder, id + ".png"), image);
    written.add(id);
  }
  index[folder] = [...written].sort();
  console.log(`${folder}: ${written.size}`);
}
await writeFile(join(output, "index.json"), JSON.stringify(index));
