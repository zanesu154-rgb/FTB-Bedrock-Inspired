import { spawnSync } from "node:child_process";
import { access, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import entityItemIcons from "../src/editor/entityItemIcons.json" with { type: "json" };
import backdropBlocks from "../src/skin/backdropBlocks.generated.json" with { type: "json" };
import { isTechnicalItem } from "../src/editor/officialCatalog.ts";
import { readOfficialCatalog } from "./official-catalog.ts";
import { atlasTexture, blockFaces, isPartialBlock, resourceJson } from "../src/editor/textureAtlas.ts";
import { colorEgg, cubeIcon, decodeTexture, flatIcon } from "../src/editor/textureAsset.ts";

import { languagePaths, revision, writeNames } from "./name-shards.ts";

const official = "https://github.com/Mojang/bedrock-samples.git";
const paths = [
  "textures/blocks/", "textures/items/", "textures/entity/", "textures/terrain_texture.json",
  "textures/item_texture.json", "blocks.json", "entity/*.json", ...languagePaths,
];
// models/entity will be fetched by the separate entity geometry renderer.
function git(args) {
  const result = spawnSync("git", args, { timeout: 180_000, encoding: "utf8" });
  if (result.status !== 0 || result.error) throw new Error(result.error?.message ?? result.stderr.trim());
}

export async function withOfficialPack(local, usePack) {
  if (local) {
    // A missing pack must fail before concurrent catalog reads can report a missing language.
    await access(local);
    return usePack(local);
  }
  const root = await mkdtemp(join(tmpdir(), "btb-official-"));
  try {
    git(["init", root]);
    git(["-C", root, "remote", "add", "origin", official]);
    git(["-C", root, "config", "remote.origin.promisor", "true"]);
    git(["-C", root, "config", "remote.origin.partialclonefilter", "blob:none"]);
    git(["-C", root, "fetch", "--depth=1", "--filter=blob:none", "origin", revision]);
    git(["-C", root, "sparse-checkout", "set", "--no-cone", ...paths.map(path => "/resource_pack/" + path), "/behavior_pack/entities/",
      ...["items", "blocks", "entities"].map(kind => `/metadata/vanilladata_modules/mojang-${kind}.json`)]);
    git(["-C", root, "checkout", "--detach", revision]);
    return await usePack(join(root, "resource_pack"), official.slice(0, -4) + "/tree/" + revision + "/resource_pack");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

export async function fillOfficialArt(root, output, index, origin = "local/resource_pack") {
  const { catalog, duplicates, discarded, textureAliases } = await readOfficialCatalog(root);
  try {
    await writeNames(root, output, catalog, origin);
  } catch (cause) {
    throw new Error("Required name index unavailable", { cause });
  }
  index.catalog = catalog;
  // The blocks offered behind the quests are shown flat, as the game tiles them.
  let backdrops = 0;
  for (const texture of Object.keys(backdropBlocks)) {
    const target = join(output, "backdrop", texture + ".png");
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(root, "textures/blocks", texture + ".png"), target).then(() => { backdrops++; }, () => {});
  }
  index.texturePaths = {};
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
  const missingNoTexture = [];
  const missingUnmatched = [];
  const technicalMissing = [];
  const wordKey = id => id.split("_").sort().join("_");
  const flatAliases = { glow_frame: "glow_item_frame", glow_item_frame: "glow_frame", frame: "item_frame", item_frame: "frame" };
  const itemKeys = Map.groupBy(Object.keys(items.texture_data ?? {}).sort(), wordKey);
  const texturePaths = new Set();
  const texturesByName = new Map();
  for (const folder of ["items", "blocks", "entity"]) {
    for (const file of await readdir(join(root, "textures", folder), { recursive: true }).catch(() => [])) {
      if (!/\.(png|tga)$/i.test(file)) continue;
      const path = `textures/${folder}/${file}`;
      texturePaths.add(path.replace(/\.(png|tga)$/i, ""));
      const key = wordKey(file.split("/").at(-1).replace(/\.(png|tga)$/i, ""));
      const matches = texturesByName.get(key) ?? [];
      matches.push(path);
      texturesByName.set(key, matches);
    }
  }
  function candidatePaths(ids, paths) {
    return [...new Set([
      ...paths.filter(path => path && texturePaths.has(path.replace(/\.(png|tga)$/i, ""))),
      ...ids.flatMap(id => texturesByName.get(wordKey(id)) ?? []),
    ])].sort();
  }
  function reportMissing(qualified, ids, paths) {
    const candidates = candidatePaths(ids, paths);
    if (qualified.startsWith("item/") && isTechnicalItem(qualified.slice(5))) {
      technicalMissing.push({ id: qualified, candidates });
      return;
    }
    if (candidates.length) missingUnmatched.push({ id: qualified, candidates });
    else missingNoTexture.push(qualified);
  }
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
  const clients = new Map();
  for (const file of (await readdir(join(root, "entity")).catch(() => [])).sort()) {
    if (!file.endsWith(".json")) continue;
    const definition = await json(`entity/${file}`).catch(() => undefined);
    const client = definition?.["minecraft:client_entity"]?.description;
    if (client?.identifier) clients.set(client.identifier.replace(/^minecraft:/, ""), client);
  }
  const eggs = new Map();
  async function spawnEgg(id) {
    if (eggs.has(id)) return eggs.get(id);
    const client = clients.get(id);
    const egg = client?.spawn_egg;
    const paths = [atlasTexture(items, egg?.texture, Number(egg?.texture_index ?? 0)),
      lookup(items, egg?.texture, "items"), atlasTexture(items, id + "_spawn_egg"), atlasTexture(items, "spawn_egg_" + id),
      `textures/items/spawn_eggs/spawn_egg_${id}`, `textures/items/spawn_eggs/${id}_spawn_egg`,
      `textures/items/spawn_eggs/${id}`];
    const image = await first(paths);
    const hex = /^#[a-f0-9]{6}$/i;
    const png = image ? flatIcon(image) : hex.test(egg?.base_color) && hex.test(egg?.overlay_color)
      ? colorEgg(egg.base_color, egg.overlay_color) : undefined;
    const result = { png, evidence: [...paths, ...Object.values(client?.textures ?? {}).filter(path => typeof path === "string")] };
    eggs.set(id, result);
    return result;
  }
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
      const item = entityItemIcons[id]?.slice("minecraft:".length);
      if (item && (sets.items.has(item) || sets.blocks.has(item))) continue;
      const { png, evidence } = await spawnEgg(id);
      if (item) {
        const flat = await first(candidatePaths([item, id], [atlasTexture(items, item), ...evidence]));
        if (flat) {
          await put("entities", id, "official-flat", flatIcon(flat));
          continue;
        }
      }
      if (png) await put("entities", id, "spawn-egg", png);
      else reportMissing(qualified, [id, id + "_spawn_egg", "spawn_egg_" + id], evidence);
      continue;
    }
    const alias = textureAliases[`minecraft:${id}`] ?? id;
    const flatKeys = [id, alias, flatAliases[id], ...(itemKeys.get(wordKey(id)) ?? [])].filter(Boolean);
    const flatPaths = flatKeys.flatMap(key => [atlasTexture(items, key), `textures/items/${key}`]);
    const block = blocks[id] ?? blocks[`minecraft:${id}`] ?? blocks[alias];
    const faces = blockFaces(block?.textures ?? (atlasTexture(terrain, id) ? id : undefined));
    const facePaths = [faces.top, faces.left, faces.right].map(face => lookup(terrain, face, "blocks"));
    // Even items covered by the release artwork need their native Bedrock atlas path.
    const nativePath = [...flatPaths, ...facePaths, `textures/blocks/${id}`, `textures/blocks/${alias}`]
      .find(path => path && texturePaths.has(path.replace(/\.(png|tga)$/i, "")));
    if (nativePath) index.texturePaths["minecraft:" + id] = nativePath.replace(/\.(png|tga)$/i, "");
    if (sets.blocks.has(id) || sets.items.has(id)) continue;
    const flat = await first(flatPaths);
    if (flat) {
      await put("items", id, "official-flat", flatIcon(flat));
      continue;
    }
    const egg = id.endsWith("_spawn_egg") ? await spawnEgg(id.slice(0, -"_spawn_egg".length)) : undefined;
    if (egg?.png) {
      await put("items", id, "spawn-egg", egg.png);
      continue;
    }
    const [top, left, right] = await Promise.all(facePaths.map(pixels));
    if (blockId && top && left && right && !isPartialBlock(id)) {
      await put("blocks", id, "official-render", cubeIcon(top, left, right));
      continue;
    }
    const side = left ?? right ?? top ?? await first([`textures/blocks/${id}`, `textures/blocks/${alias}`]);
    if (side) await put("blocks", id, "official-flat", flatIcon(side));
    else reportMissing(qualified, flatKeys, [...flatPaths, ...facePaths, ...egg?.evidence ?? []]);
  }
  for (const folder of Object.keys(sets)) index[folder].sort();
  return { sources: frequencies, backdrops, missingCount: missingNoTexture.length + missingUnmatched.length, missingNoTexture, missingUnmatched, technicalMissing, duplicates, discarded };
}
