import fs from "node:fs";
import path from "node:path";

type VanillaName = { key: string; en_US: string; zh_CN: string };
type VanillaNames = Record<string, VanillaName>;

const REQUIRED = ["textures/items", "textures/blocks", "item_texture.json", "terrain_texture.json"];

export function scanVanillaDir(root: string): { ok: true; icons: Record<string, string>; names: VanillaNames } | { ok: false; missing: string[] } {
  const missing = REQUIRED.filter((rel) => !fs.existsSync(path.join(root, rel)));
  if (missing.length) return { ok: false, missing: missing.map((rel) => path.join(root, rel)) };
  const icons: Record<string, string> = {};
  readTextureMap(path.join(root, "item_texture.json"), icons);
  readTextureMap(path.join(root, "terrain_texture.json"), icons);
  return { ok: true, icons, names: readVanillaNames(root, icons) };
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

function readVanillaNames(root: string, icons: Record<string, string>): VanillaNames {
  const read = (locale: string) => {
    const file = path.join(root, "texts", locale + ".lang");
    if (!fs.existsSync(file)) return new Map<string, string>();
    return new Map([...fs.readFileSync(file, "utf8").matchAll(/^([^#=\s][^=\r\n]*)=([^\t\r\n]*)/gm)]
      .map(([, key, value]) => [key.trim(), value.trim()]));
  };
  const en = read("en_US");
  const zh = read("zh_CN");
  const names: VanillaNames = {};
  for (const [key, en_US] of en) {
    const zh_CN = zh.get(key);
    if (!en_US || !zh_CN) continue;
    const match = /^(item|tile|entity|biome)\.(?:minecraft:)?(.+?)(?:\.name)?$/.exec(key);
    if (!match) continue;
    const [, category, value] = match;
    const id = "minecraft:" + value.replace(/[A-Z]/g, letter => "_" + letter.toLowerCase()).toLowerCase();
    const kind = category === "item" || category === "tile" ? "item" : category;
    if (kind === "item" && !Object.hasOwn(icons, id)) continue;
    names[`${kind}/${id}`] ??= { key, en_US, zh_CN };
  }
  return names;
}
