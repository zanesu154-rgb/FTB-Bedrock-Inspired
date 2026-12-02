import fs from "node:fs";
import path from "node:path";

const REQUIRED = ["textures/items", "textures/blocks", "item_texture.json", "terrain_texture.json"];

export function scanVanillaDir(root: string): { ok: true; icons: Record<string, string> } | { ok: false; missing: string[] } {
  const missing = REQUIRED.filter((rel) => !fs.existsSync(path.join(root, rel)));
  if (missing.length) return { ok: false, missing: missing.map((rel) => path.join(root, rel)) };
  const icons: Record<string, string> = {};
  readTextureMap(path.join(root, "item_texture.json"), icons);
  readTextureMap(path.join(root, "terrain_texture.json"), icons);
  return { ok: true, icons };
}

function readTextureMap(file: string, into: Record<string, string>) {
  const json = JSON.parse(fs.readFileSync(file, "utf8")) as { texture_data?: Record<string, { textures?: string | string[] }> };
  for (const [key, value] of Object.entries(json.texture_data ?? {})) {
    const texture = Array.isArray(value.textures) ? value.textures[0] : value.textures;
    if (!texture) continue;
    const id = key.includes(":") ? key : `minecraft:${key}`;
    into[id] = texture.replace(/\.png$/, "");
  }
}
