import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readOfficialCatalog } from "./official-catalog.ts";
import { atlasTexture, blockFaces, isPartialBlock, resourceJson } from "../src/editor/textureAtlas.ts";
import { colorEgg, cubeIcon, decodeTexture, flatIcon } from "../src/editor/textureAsset.ts";

const official = "https://github.com/Mojang/bedrock-samples.git";
const paths = [
  "textures/blocks/", "textures/items/", "textures/entity/", "textures/terrain_texture.json",
  "textures/item_texture.json", "blocks.json", "entity/*.json", "texts/en_US.lang", "texts/zh_CN.lang",
];
// models/entity will be fetched by the separate entity geometry renderer.
function git(args) {
  const result = spawnSync("git", args, { timeout: 180_000, encoding: "utf8" });
  if (result.status !== 0 || result.error) throw new Error(result.error?.message ?? result.stderr.trim());
}

export async function withOfficialPack(local, usePack) {
  if (local) return usePack(local);
  const root = await mkdtemp(join(tmpdir(), "btb-official-"));
  try {
    git(["clone", "--depth", "1", "--filter=blob:none", "--no-checkout", official, root]);
    git(["-C", root, "sparse-checkout", "set", "--no-cone", ...paths.map(path => "/resource_pack/" + path), "/behavior_pack/entities/",
      ...["items", "blocks", "entities"].map(kind => `/metadata/vanilladata_modules/mojang-${kind}.json`)]);
    git(["-C", root, "checkout", "HEAD"]);
    return await usePack(join(root, "resource_pack"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

export async function fillOfficialArt(root, output, index) {
  const { catalog, duplicates, discarded, textureAliases } = await readOfficialCatalog(root);
  index.catalog = catalog;
  const names = [
    ...Object.entries(catalog.items).map(([id, entry]) => [`item/${id}`, entry]),
    ...Object.entries(catalog.entities).map(([id, entry]) => [`entity/${id}`, entry]),
  ];
  const json = async path => resourceJson(await readFile(join(root, path), "utf8"));
  const [items, terrain, blocks] = await Promise.all([
    json("textures/item_texture.json"), json("textures/terrain_texture.json"), json("blocks.json"),
  ]);
  const sets = Object.fromEntries(["blocks", "items", "entities"].map(folder => [folder, new Set(index[folder])]));
  const frequencies = { release: Object.keys(index.sources).length, "official-render": 0, "official-flat": 0, "spawn-egg": 0 };
  const missing = [];
  const decoded = new Map();
  async function pixels(path) {
    if (!path || !/^textures\/[a-z0-9_./-]+$/i.test(path) || path.split("/").includes("..")) return;
    if (!decoded.has(path)) decoded.set(path, (async () => {
      for (const ext of /\.(png|tga)$/i.test(path) ? [""] : [".png", ".tga"]) {
        try { return decodeTexture(await readFile(join(root, path + ext))); } catch { /* Missing or unsupported texture. */ }
      }
    })());
    return decoded.get(path);
  }
  async function first(paths) {
    for (const path of new Set(paths)) {
      const image = await pixels(path);
      if (image) return image;
    }
  }
  const lookup = (atlas, key, dir) => key && (atlasTexture(atlas, key) ?? (key.startsWith("textures/") ? key : `textures/${dir}/${key}`));
  async function put(folder, id, source, png) {
    await mkdir(join(output, folder), { recursive: true });
    await writeFile(join(output, folder, id + ".png"), png);
    sets[folder].add(id);
    index[folder].push(id);
    index.sources[`${folder}/${id}`] = source;
    frequencies[source]++;
  }

  for (const [qualified, { block: blockId }] of names) {
    const match = /^(item|tile|entity)\/minecraft:([a-z0-9_]+)$/.exec(qualified);
    if (!match) continue;
    const [, category, id] = match;
    if (category === "entity") {
      if (sets.entities.has(id) || index.entityAliases[id] || sets.entities.has(id + "_adult")) continue;
      const definition = await json(`entity/${id}.entity.json`).catch(() => undefined);
      const egg = definition?.["minecraft:client_entity"]?.description?.spawn_egg;
      const image = await first([lookup(items, egg?.texture, "items"), atlasTexture(items, id + "_spawn_egg"),
        atlasTexture(items, "spawn_egg_" + id), `textures/items/spawn_eggs/spawn_egg_${id}`]);
      const hex = /^#[a-f0-9]{6}$/i;
      const png = image ? flatIcon(image) : hex.test(egg?.base_color) && hex.test(egg?.overlay_color)
        ? colorEgg(egg.base_color, egg.overlay_color) : undefined;
      if (png) await put("entities", id, "spawn-egg", png);
      else missing.push(qualified);
      continue;
    }
    if (sets.blocks.has(id) || sets.items.has(id)) continue;
    const alias = textureAliases[`minecraft:${id}`] ?? id;
    const flat = await first([atlasTexture(items, id), atlasTexture(items, alias), `textures/items/${id}`,
      `textures/items/${alias}`]);
    if (flat) {
      await put("items", id, "official-flat", flatIcon(flat));
      continue;
    }
    const block = blocks[id] ?? blocks[`minecraft:${id}`] ?? blocks[alias];
    const faces = blockFaces(block?.textures ?? (atlasTexture(terrain, id) ? id : undefined));
    const [top, left, right] = await Promise.all([faces.top, faces.left, faces.right].map(face => pixels(lookup(terrain, face, "blocks"))));
    if (blockId && top && left && right && !isPartialBlock(id)) {
      await put("blocks", id, "official-render", cubeIcon(top, left, right));
      continue;
    }
    const side = left ?? right ?? top ?? await first([`textures/blocks/${id}`, `textures/blocks/${alias}`]);
    if (side) await put("blocks", id, "official-flat", flatIcon(side));
    else missing.push(qualified);
  }
  for (const folder of Object.keys(sets)) index[folder].sort();
  return { sources: frequencies, missingCount: missing.length, missing, duplicates, discarded };
}
