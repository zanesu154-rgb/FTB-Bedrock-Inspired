import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import JSZip from "jszip";

const [output = "dist/editor-art", ...archives] = process.argv.slice(2);
const release = "https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired/releases/download/Sample";
const folders = ["blocks", "items"];
const index = {};

for (const [i, folder] of folders.entries()) {
  const bytes = archives[i] ? await readFile(archives[i]) : await fetch(`${release}/${folder}.zip`).then(response => {
    if (!response.ok) throw new Error(`${folder}.zip: HTTP ${response.status}`);
    return response.arrayBuffer();
  });
  const zip = await JSZip.loadAsync(bytes);
  const images = Object.values(zip.files).filter(entry => !entry.dir && new RegExp(`^${folder}/[a-z0-9_]+\\.png$`).test(entry.name));
  if (!images.length) throw new Error(`No images in ${folder}.zip`);
  await mkdir(join(output, folder), { recursive: true });
  for (const entry of images) {
    const image = await entry.async("nodebuffer");
    if (image.length < 24 || image.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
        image.readUInt32BE(16) !== 64 || image.readUInt32BE(20) !== 64) {
      throw new Error(`Expected a 64×64 PNG: ${entry.name}`);
    }
    await writeFile(join(output, entry.name), image);
  }
  index[folder] = images.map(entry => entry.name.slice(folder.length + 1, -4)).sort();
  console.log(`${folder}: ${images.length}`);
}
await writeFile(join(output, "index.json"), JSON.stringify(index));
