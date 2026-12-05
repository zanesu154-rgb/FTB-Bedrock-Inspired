import { vanillaChineseOverrides, vanillaNameOverrides, vanillaNameVariant } from "./vanillaNameOverrides";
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

/** Reads the Mojang metadata distribution without requiring any texture PNGs. */
export function scanBedrockResourcePack(root: string, releaseIds: readonly string[] = []): VanillaNames {
  const readLocale = (locale: string) => new Map([...fs.readFileSync(path.join(root, "texts", locale + ".lang"), "utf8")
    .matchAll(/^([^#=\s][^=\r\n]*)=([^\t\r\n]*)/gm)].map(([, key, value]) => [key.trim(), value.trim()]));
  const en = readLocale("en_US");
  const zh = readLocale("zh_CN");
  const normalize = (value: string) => value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const sorted = (value: string) => value.split("_").sort().join("_");
  const names: VanillaNames = {};
  const byId = new Map<string, string>();
  const byEnglish = new Map<string, string>();
  const byTokens = new Map<string, Set<string>>();
  const ids = new Set(releaseIds);
  const atlases = new Map<string, Set<string>>();
  for (const source of ["item_texture.json", "terrain_texture.json"]) {
    const file = fs.readFileSync(path.join(root, "textures", source), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const { texture_data = {} } = JSON.parse(file) as { texture_data?: Record<string, { textures?: unknown }> };
    for (const [key, row] of Object.entries(texture_data)) {
      const id = normalize(key.replace(/^minecraft:/, ""));
      if (!id) continue;
      ids.add(id);
      for (const entry of Array.isArray(row.textures) ? row.textures : [row.textures]) {
        const texture = typeof entry === "string" ? entry : entry?.path;
        if (typeof texture !== "string") continue;
        const filename = normalize(path.basename(texture).replace(/\.png$/i, ""));
        const aliases = atlases.get(filename) ?? new Set<string>();
        aliases.add(id);
        atlases.set(filename, aliases);
      }
    }
  }
  const localized = (key?: string): VanillaName | undefined => {
    const en_US = key && en.get(key), zh_CN = key && zh.get(key);
    return key && en_US && zh_CN ? { key, en_US, zh_CN } : undefined;
  };
  for (const [key, value] of en) {
    const match = /^(item|tile|entity|biome)\.(?:minecraft:)?(.+?)(?:\.name)?$/.exec(key);
    const text = localized(key);
    if (!match || !text || /\.(desc|description|lore|extended)$/.test(key)) continue;
    const [, category, stem] = match;
    const id = normalize(stem);
    if (category === "entity" || category === "biome") {
      names[`${category}/minecraft:${id}`] ??= text;
      continue;
    }
    if (!byId.has(id)) byId.set(id, key);
    const english = normalize(value);
    if (!byEnglish.has(english)) byEnglish.set(english, key);
    const tokens = sorted(id);
    const matches = byTokens.get(tokens) ?? new Set<string>();
    matches.add(key);
    byTokens.set(tokens, matches);
    ids.add(id);
  }
  const direct = (id: string) => localized(vanillaNameOverrides[id]) ??
    ["item", "tile"].flatMap(category => [`${category}.${id}.name`, `${category}.minecraft:${id}.name`,
      `${category}.${id}`, `${category}.minecraft:${id}`]).map(localized).find(Boolean) ??
    localized(byId.get(id)) ?? localized(byEnglish.get(id));
  for (const id of [...ids].sort()) {
    const variant = vanillaNameVariant(id);
    const tokens = byTokens.get(sorted(id));
    const candidates = [...(atlases.get(id) ?? [])].map(direct).filter((value): value is VanillaName => !!value);
    const atlasMatch = candidates.length && candidates.every(row => row.en_US === candidates[0].en_US && row.zh_CN === candidates[0].zh_CN)
      ? candidates[0] : undefined;
    const matched = direct(id) ?? localized(variant.key) ?? (variant.id ? direct(variant.id) : undefined) ??
      (tokens?.size === 1 ? localized([...tokens][0]) : undefined) ?? atlasMatch;
    if (matched) {
      const disc = /^music_disc_(.+)$/.exec(id);
      const subtitle = disc ? localized(`item.record_${disc[1]}.desc`) : undefined;
      names[`item/minecraft:${id}`] = subtitle ? { key: subtitle.key, en_US: `${matched.en_US} · ${subtitle.en_US}`,
        zh_CN: `${matched.zh_CN} · ${subtitle.zh_CN}` } : { ...matched, zh_CN: vanillaChineseOverrides[id] ?? matched.zh_CN };
    }
  }
  return Object.fromEntries(Object.entries(names).sort(([left], [right]) => left.localeCompare(right, "en")));
}
