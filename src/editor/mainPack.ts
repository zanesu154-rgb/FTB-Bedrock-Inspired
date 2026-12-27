import { loadModule } from "../ui/loadModule";
import { hasUseComponent } from "../schema/useOnBlock";
import { parseStructures, type Structures, type Placement } from "./structureCatalog";
import { isTechnicalEntity } from "./officialCatalog";
import { packRecipe, readRecipes } from "./recipeSource";
import { mergeUi, readPictures, readStations, type PackUi } from "./stationSource";
import { atlasTexture, blockFaces, fields, isPartialBlock, resourceJson } from "./textureAtlas";
import { colorEgg, cubeIcon, decodeTexture, flatIcon } from "./textureAsset";
import { blockGeometryIcon, defaultBlockVisual, faceMaterial } from "./blockGeometry";
import JSZip from "jszip";
import { linkLootTables, lootReferences, type LootIndex } from "./lootReferences";
import { isLootTablePath, normalizeLootTable, isResourceId } from "../schema/quest";
import { parseLang, type LangPack } from "../schema/lang";

export type ItemNames = Record<string, Partial<Record<keyof LangPack, string>>>;
export const ITEM_CATALOG = "tzgq/main-pack-items.json";
const locales = ["zh_CN", "en_US"] as const;
export const isItemIdentifier = isResourceId;
export const cleanItemName = (name: string) => name.replace(/§./g, "").split(/\t|\r|\n/)[0].trim();

type PackTitle = { name: string; version?: [number, number, number] };
export type PackReference = PackTitle & { uuid?: string; addon?: PackTitle };
export type ImportedResource = {
  id: string; kind: "item" | "block" | "entity" | "biome" | "dimension" | "structure"; placement?: Placement; names: ItemNames[string];
  packs: PackReference[]; placeable?: boolean; spawnEgg?: boolean; technical?: boolean; textures?: string[];
  placesBlock?: string; hasUseComponent?: boolean; tameable?: boolean; breedable?: boolean;
  lootTables?: string[];
  icon?: { url: string; path?: string };
};
export type ImportedResources = Record<string, ImportedResource>;
export const MAIN_PACK_CATALOG = "tzgq/main-pack-resources.json";
export const importedResourceKey = (id: string, entity = false) => entity ? "entity:" + id : id;
export const catalogKeyFor = (kind: ImportedResource["kind"], id: string) =>
  kind === "structure" || kind === "dimension" || kind === "biome" ? kind + ":" + id : importedResourceKey(id, kind === "entity");
const byteSource = (entry: { async: (kind: "uint8array") => Promise<Uint8Array> }) => () => entry.async("uint8array");
type SourceFile = () => Promise<Uint8Array>;
type Archive = ArrayBuffer | Uint8Array;
type Pack = { files: Map<string, SourceFile>; archive: number; fallback: string };
const definitionPath = /^(items|blocks|entities|biomes)\/.+\.json$/i;

async function splitPacks(archives: Archive[], directory: readonly File[] = []): Promise<Pack[]> {
  const packs: Pack[] = [];
  function split(entries: Map<string, SourceFile>, archive: number, fallback: string) {
    const grouped = new Map<string, Map<string, SourceFile>>();
    const roots = [...entries.keys()].filter(name => /(?:^|\/)manifest\.json$/i.test(name))
      .map(name => name.slice(0, -"manifest.json".length)).sort((a, b) => b.length - a.length);
    for (const [name, read] of entries) {
      const marker = /(?:^|\/)(?:items|blocks|entities|biomes|scripts|loot_tables|recipes|worldgen|structures|entity|models|textures|texts|ui)\/|(?:^|\/)blocks\.json$/.exec(name);
      const root = roots.find(path => name.startsWith(path)) ??
        (marker ? name.slice(0, marker.index + Number(marker[0].startsWith("/"))) : undefined);
      if (root === undefined) continue;
      const group = grouped.get(root) ?? new Map();
      group.set(name.slice(root.length), read);
      grouped.set(root, group);
    }
    for (const [root, files] of grouped) packs.push({ files, archive, fallback: root.split("/").filter(Boolean).at(-1) || fallback });
  }

  async function zipPacks(bytes: Archive, archive: number, fallback: string, depth = 0) {
    const zip = await JSZip.loadAsync(bytes);
    const flat = new Map<string, SourceFile>();
    for (const entry of Object.values(zip.files)) {
      if (entry.dir) continue;
      if (depth < 2 && /\.(mcpack|mcaddon|zip)$/i.test(entry.name)) {
        await zipPacks(await entry.async("uint8array"), archive, entry.name.split("/").at(-1)!, depth + 1);
      } else flat.set(entry.name, byteSource(entry));
    }
    split(flat, archive, fallback);
  }

  for (const [index, bytes] of archives.entries()) await zipPacks(bytes, index, "Add-on " + (index + 1));
  if (directory.length) split(new Map(directory.map(file => [file.webkitRelativePath || file.name,
    async () => new Uint8Array(await file.arrayBuffer())])), archives.length, "Add-on folder");
  return packs;
}

export async function readMainPackCatalog(archives: Archive[], directory: readonly File[] = []): Promise<ImportedResources> {
  return (await readPackImport(archives, directory)).catalog;
}

function technicalDescription(description: Record<string, unknown>) {
  const menu = fields(description.menu_category);
  return menu.is_hidden_in_commands === true ||
    (description.menu_category == null && description.category == null) ||
    menu.category === "none" || description.category === "none";
}

// A block and its inventory item can also come from different archives.
function withCompanionStatus(resource: ImportedResource, previous?: ImportedResource) {
  if (!previous || previous.kind === resource.kind || previous.kind === "entity" || resource.kind === "entity") return resource;
  const item = resource.kind === "item" ? resource : previous;
  return { ...resource, hasUseComponent: item.hasUseComponent, placesBlock: item.placesBlock, technical: !!(previous.technical && resource.technical) };
}

// Resolve after reading both sides. Multiple placers can share a block, so
// propagate ordinary status throughout the group regardless of file order.
function resolveCompanions(resources: ImportedResources) {
  const links = new Map<string, string[]>();
  for (const { id, placesBlock } of Object.values(resources)) {
    if (!placesBlock || placesBlock === id) continue;
    const target = resources[placesBlock];
    if (!target || (target.kind !== "block" && !target.placeable)) continue;
    if (!links.has(placesBlock)) links.set(placesBlock, []);
    links.get(placesBlock)!.push(id);
    if (!links.has(id)) links.set(id, []);
    links.get(id)!.push(placesBlock);
  }
  const ordinary = [...links.keys()].filter(id => !resources[id].technical);
  for (const id of ordinary) for (const other of links.get(id)!) {
    if (!resources[other].technical) continue;
    resources[other] = { ...resources[other], technical: false };
    ordinary.push(other);
  }
  return resources;
}

export async function readPackImport(archives: Archive[], directory: readonly File[] = []) {
  const packs = await splitPacks(archives, directory);
  async function readJson(pack: Pack, path: string) {
    const bytes = await pack.files.get(path)?.();
    return bytes ? fields(resourceJson(new TextDecoder().decode(bytes))) : {};
  }
  const bundles = await Promise.all(packs.map(async pack => {
    const manifest = await readJson(pack, "manifest.json");
    const header = fields(manifest.header);
    const language: LangPack = { zh_CN: {}, en_US: {} };
    const declared = await pack.files.get("texts/languages.json")?.();
    const known = declared ? resourceJson(new TextDecoder().decode(declared)) : [];
    for (const locale of locales) {
      const alternatives = Array.isArray(known) ? known.filter((value): value is string => typeof value === "string" &&
        /^[a-z]{2}_[A-Z]{2}$/.test(value) && value.startsWith(locale.slice(0, 3)) && value !== locale) : [];
      for (const fileLocale of [...alternatives, locale]) {
        const bytes = await pack.files.get(`texts/${fileLocale}.lang`)?.();
        if (bytes) Object.assign(language[locale], parseLang(new TextDecoder().decode(bytes).replace(/^\uFEFF/, "")));
      }
    }
    const name = typeof header.name === "string" ? header.name : pack.fallback;
    const version = header.version;
    const reference: PackReference = {
      name: cleanItemName(language.zh_CN[name] || language.en_US[name] || name),
      uuid: typeof header.uuid === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(header.uuid) ? header.uuid : undefined,
      version: Array.isArray(version) && version.length === 3 && version.every(value => Number.isSafeInteger(value) && value >= 0)
        ? [version[0], version[1], version[2]] : undefined,
    };
    const clients = new Map<string, Record<string, unknown>>();
    const models = new Map<string, Record<string, unknown>>();
    for (const path of pack.files.keys()) if (/^entity\/.+\.json$/i.test(path)) {
      const description = fields(fields((await readJson(pack, path))["minecraft:client_entity"]).description);
      if (typeof description.identifier === "string") clients.set(description.identifier, description);
    }
    for (const path of pack.files.keys()) if (/^models\/.+\.json$/i.test(path)) {
      const geometries = (await readJson(pack, path))["minecraft:geometry"];
      if (!Array.isArray(geometries)) continue;
      for (const geometry of geometries.map(fields)) {
        const id = fields(geometry.description).identifier;
        if (typeof id === "string" && !models.has(id)) models.set(id, geometry);
      }
    }
    const modules = Array.isArray(manifest.modules) ? manifest.modules.map(fields) : [];
    const behaviorScripts = !modules.length || modules.some(m => m.type === "data" || m.type === "script");
    const dependencies = new Set((Array.isArray(manifest.dependencies) ? manifest.dependencies : [])
      .map(entry => fields(entry).uuid).filter((id): id is string => typeof id === "string").map(id => id.toLowerCase()));
    return { ...pack, headerName: header.name, resourcePack: modules.some(m => m.type === "resources"),
      behaviorScripts, reference, language, clients, models, dependencies,
      items: await readJson(pack, "textures/item_texture.json"), terrain: await readJson(pack, "textures/terrain_texture.json"),
      blocks: await readJson(pack, "blocks.json") };
  }));

  // Keep each manifest identity intact. Only the display title follows the paired BP.
  const behaviors = bundles.filter(b => b.behaviorScripts && !b.resourcePack);
  for (const rp of bundles.filter(b => b.resourcePack)) {
    const uuid = rp.reference.uuid?.toLowerCase();
    const matching = behaviors.filter(b => typeof b.headerName === "string" && b.headerName === rp.headerName &&
      b.reference.version && b.reference.version.join(".") === rp.reference.version?.join("."));
    // Many unrelated archives use the same localization key ("pack.name").
    const bp = (uuid ? behaviors.find(b => b.dependencies.has(uuid)) : undefined) ??
      matching.find(b => b.archive === rp.archive) ?? (matching.length === 1 ? matching[0] : undefined);
    if (bp) rp.reference.addon = { name: bp.reference.name, version: bp.reference.version };
  }

  const catalog: ImportedResources = {};
  const structures = new Map<number, Structures>();
  const lootTables = new Map<number, LootIndex>();
  const recipeFiles = new Map<number, unknown[]>();
  const itemTags: Record<string, string[]> = {};
  const catalogs = new Map<number, ImportedResources>();
  for (const behavior of bundles) {
    // Explicit UUID dependencies win, then resources in the same add-on.
    const associated = bundles.filter(pack => pack !== behavior && pack.reference.uuid &&
      behavior.dependencies.has(pack.reference.uuid.toLowerCase()));
    const resources = [...new Set([behavior, ...associated, ...bundles.filter(pack => pack.archive === behavior.archive),
      ...bundles.filter(pack => !pack.reference.uuid || !behavior.reference.uuid)])];
    const lang = (locale: keyof LangPack, key: string) => resources.map(pack => pack.language[locale][key]).find(Boolean);
    const worldFiles = [...behavior.files.keys()].filter(path => /^worldgen\/(structure_sets|structures)\/.+\.json$/i.test(path));
    if (worldFiles.length) {
      const parsed = parseStructures(await Promise.all(worldFiles.map(path => readJson(behavior, path))), behavior.reference, id => {
        const names: ItemNames[string] = {};
        for (const locale of locales) {
          const name = lang(locale, "structure." + id + ".name") || lang(locale, "structure." + id) || lang(locale, id);
          if (name) names[locale] = cleanItemName(name);
        }
        return names;
      });
      structures.set(behavior.archive, { ...structures.get(behavior.archive), ...parsed });
    }
    const texCache = new Map<string, Promise<{ pack: PackReference; path: string; pixels: ReturnType<typeof decodeTexture> } | undefined>>();
    async function findTexture(path: string | undefined) {
      if (!path || !/^textures\/[a-z0-9_./-]+$/i.test(path) || path.split("/").some(segment => !segment || segment === ".." || segment === ".")) return;
      const root = path.replace(/\.(png|tga)$/i, "");
      if (!texCache.has(path)) texCache.set(path, (async () => {
        for (const pack of resources) for (const extension of [".png", ".tga"]) {
          const bytes = await pack.files.get(root + extension)?.();
          if (!bytes) continue;
          try { return { path: root, pixels: decodeTexture(bytes), pack: pack.reference }; } catch { /* Unsupported or corrupt image. */ }
        }
      })());
      return texCache.get(path);
    }
    const atlas = (type: "items" | "terrain", key: string | undefined, variant = 0) => key?.startsWith("textures/") ? key :
      key && resources.map(pack => atlasTexture(pack[type], key, variant)).find(Boolean);
    // A model covered in vanilla textures cannot be drawn from the pack alone. Many packs ship a finished picture of it for their guide.
    let guidePictures: Map<string, string> | undefined;
    const guidePicture = (short: string) => {
      guidePictures ??= new Map(resources.flatMap(pack => [...pack.files.keys()]).flatMap(path => {
        const name = /^textures\/(?:.+\/)?([^/]+_(?:render|icon))\.(?:png|tga)$/i.exec(path)?.[1];
        return name ? [[name.toLowerCase(), path] as const] : [];
      }).reverse());
      return guidePictures.get(short.toLowerCase() + "_render") ?? guidePictures.get(short.toLowerCase() + "_icon");
    };
    const itemPath = (...keys: (string | undefined)[]) => keys.map(key => atlas("items", key)).find(Boolean);

    function addWorldResource(worldKind: "dimension" | "biome", id: string) {
      const names: ItemNames[string] = {};
      for (const locale of locales) {
        const prefix = worldKind + "." + id;
        const value = lang(locale, prefix + ".name") || lang(locale, prefix) || lang(locale, id);
        if (value) names[locale] = cleanItemName(value);
      }
      const key = catalogKeyFor(worldKind, id);
      const own = catalogs.get(behavior.archive) ?? {};
      catalogs.set(behavior.archive, own);
      catalog[key] = own[key] = { id, kind: worldKind, names, packs: [behavior.reference] };
    }

    const scripts = new Map<string, string>();
    for (const [path, read] of behavior.files) {
      if (behavior.behaviorScripts && /^scripts\/.+\.js$/i.test(path)) {
        scripts.set(path, new TextDecoder().decode(await read()));
        continue;
      }
      if (path.startsWith("loot_tables/") && path.endsWith(".json") && isLootTablePath(path)) {
        const refs = lootReferences(await readJson(behavior, path));
        if (!refs.items.length && !refs.tables.length) continue;
        const index: LootIndex = lootTables.get(behavior.archive) ?? Object.create(null);
        index[normalizeLootTable(path)] = refs;
        lootTables.set(behavior.archive, index);
        continue;
      }
      if (/^recipes\/.+\.json$/i.test(path)) {
        const list = recipeFiles.get(behavior.archive) ?? [];
        list.push(await readJson(behavior, path));
        recipeFiles.set(behavior.archive, list);
        continue;
      }
      if (!definitionPath.test(path)) continue;
      const data = await readJson(behavior, path);
      if (/^biomes\//i.test(path)) {
        const id = fields(fields(data["minecraft:biome"]).description).identifier;
        if (typeof id === "string" && isItemIdentifier(id)) addWorldResource("biome", id);
        continue;
      }
      const kind = (["item", "block", "entity"] as const).find(key => data[`minecraft:${key}`]);
      if (!kind) continue;
      const definition = fields(data[`minecraft:${kind}`]);
      const description = fields(definition.description);
      const id = description.identifier;
      if (typeof id !== "string" || !isItemIdentifier(id)) continue;
      const components = fields(definition.components);
      // Item tags, so that recipes asking for one can list its items.
      const declaredTags = kind === "item" ? fields(components["minecraft:tags"]).tags : undefined;
      if (Array.isArray(declaredTags)) for (const tag of declaredTags) if (typeof tag === "string") (itemTags[tag] ??= []).push(id);
      const placer = fields(components["minecraft:block_placer"]).block;
      const placesBlock = typeof placer === "string" ? placer : fields(placer).name;
      const name = components["minecraft:display_name"];
      const key = typeof name === "string" ? name : fields(name).value;
      const category = kind === "block" ? "tile" : kind;
      const names: ItemNames[string] = {};
      const short = id.split(":")[1];
      for (const locale of locales) {
        const value = (typeof key === "string" && lang(locale, key)) || lang(locale, `${category}.${id}.name`) ||
          lang(locale, `${category}.${id}`) || (kind === "entity" && lang(locale, `item.spawn_egg.entity.${id}.name`)) ||
          (typeof key === "string" && !/^(?:item|tile|block|entity)\./.test(key) ? key : undefined);
        if (value) names[locale] = cleanItemName(value);
      }
      const refs = new Map<string, PackReference>();
      const addPack = (reference: PackReference) => refs.set(reference.uuid || reference.name, reference);
      addPack(behavior.reference);
      for (const pack of associated) addPack(pack.reference);
      const json = resources.map(pack => pack.clients.get(id)).find(Boolean);
      const egg = { ...fields(definition.spawn_egg), ...fields(description.spawn_egg), ...fields(json?.spawn_egg) };
      const textures = Object.values(fields(json?.textures)).filter((value): value is string => typeof value === "string");
      const iconComponent = components["minecraft:icon"];
      const iconKey = typeof iconComponent === "string" ? iconComponent :
        fields(fields(iconComponent).textures).default ?? fields(iconComponent).texture;
      const explicitItem = typeof iconKey === "string" ? iconKey : undefined;
      let flatPath = itemPath(explicitItem, id, short);
      if (!flatPath && kind === "item") {
        flatPath = (await findTexture(`textures/items/${explicitItem ?? short}`))?.path;
      }
      let png: Uint8Array | undefined;
      let sourcePath: string | undefined;
      if (kind === "block") {
        const visual = defaultBlockVisual(definition, components);
        const modelId = visual.model;
        const modelPack = typeof modelId === "string" ? resources.find(pack => pack.models.has(modelId)) : undefined;
        const flat = await findTexture(flatPath);
        if (typeof modelId === "string" && modelPack && !(explicitItem && flat)) {
          const texturePacks = new Set<PackReference>();
          png = await blockGeometryIcon(modelPack.models.get(modelId)!, visual, async name => {
            const key = faceMaterial(visual.materials, name).texture;
            const texture = typeof key === "string" ? await findTexture(atlas("terrain", key)) : undefined;
            if (texture) texturePacks.add(texture.pack);
            return texture?.pixels;
          });
          if (png) {
            addPack(modelPack.reference);
            for (const pack of texturePacks) addPack(pack);
          }
        }
        if (!png && !flat) {
          const materials = visual.materials;
          const faces = blockFaces(Object.keys(materials).length ? Object.fromEntries(Object.keys(materials).map(face =>
            [face, faceMaterial(materials, face).texture])) : resources.map(pack => fields(pack.blocks[id] ?? pack.blocks[short]).textures).find(Boolean));
          const [top, left, right] = await Promise.all([faces.top, faces.left, faces.right].map(face => findTexture(atlas("terrain", face))));
          if ((!modelId || modelId === "minecraft:geometry.full_block") && !isPartialBlock(short) && top && left && right) {
            png = cubeIcon(top.pixels, left.pixels, right.pixels);
            for (const side of [top, left, right]) addPack(side.pack);
          } else flatPath = left?.path ?? right?.path ?? top?.path;
        }
      }
      if (kind === "entity") {
        flatPath = typeof egg.texture === "string" ? atlas("items", egg.texture, Number(egg.texture_index ?? 0)) : itemPath(`${short}_spawn_egg`, `spawn_egg_${short}`);
      }
      if (!png) {
        const flat = await findTexture(flatPath) ?? (kind === "entity" ? undefined : await findTexture(guidePicture(short)));
        if (flat) {
          png = flatIcon(flat.pixels);
          sourcePath = flat.path;
          addPack(flat.pack);
        } else if (kind === "entity" && typeof egg.base_color === "string" && typeof egg.overlay_color === "string" &&
            /^#[a-f0-9]{6}$/i.test(egg.base_color) && /^#[a-f0-9]{6}$/i.test(egg.overlay_color)) {
          png = colorEgg(egg.base_color, egg.overlay_color);
          const clientPack = resources.find(pack => pack.clients.has(id));
          if (clientPack) addPack(clientPack.reference);
        }
      }
      const spawnEgg = Object.keys(egg).length > 0 || !!sourcePath && kind === "entity";
      const entityComponents = kind === "entity" ? [...Object.values(fields(definition.component_groups)).map(fields), components] : [];
      const catalogKey = importedResourceKey(id, kind === "entity");
      const own = catalogs.get(behavior.archive) ?? {};
      catalogs.set(behavior.archive, own);
      const previous = own[catalogKey];
      const resource: ImportedResource = {
        id, kind, names, packs: [...refs.values()],
        ...(kind === "item" ? { hasUseComponent: hasUseComponent(components) } : {}),
        ...(kind === "entity" ? { textures, spawnEgg,
          breedable: entityComponents.some(group => "minecraft:breedable" in group),
          tameable: entityComponents.some(group => "minecraft:tameable" in group || "minecraft:tamemount" in group),
          technical: isTechnicalEntity(entityComponents) } :
          { technical: technicalDescription(description) }),
        ...(kind === "item" && typeof placesBlock === "string" && isItemIdentifier(placesBlock) ? { placesBlock } : {}),
        ...(png ? { icon: { path: sourcePath, url: pngDataUrl(png) } } : {}),
      };
      // A companion item may reference a block without supplying inventory artwork of its own.
      if (previous && previous.kind !== kind && kind !== "entity") {
        const [item, block] = kind === "item" ? [resource, previous] : [previous, resource];
        if (!item.icon && block.icon) {
          item.icon = block.icon;
          item.packs = [...new Map([...item.packs, ...block.packs].map(pack => [pack.uuid || pack.name, pack])).values()];
        }
        item.technical = item.technical && block.technical;
        item.placeable = true;
        item.names = { ...block.names, ...item.names };
        own[catalogKey] = item;
      } else own[catalogKey] = resource;
      catalog[catalogKey] = withCompanionStatus(own[catalogKey], catalog[catalogKey]);
    }
    if (scripts.size) {
      const { scriptDimensions } = await loadModule(import("./scriptDimensions"));
      for (const id of scriptDimensions(scripts)) addWorldResource("dimension", id);
    }
  }
  // Keep companion resource packs, but omit unrelated archives in a batch.
  const used = new Set([...catalogs.values()].flatMap(resources => Object.values(resources).flatMap(resource => resource.packs)));
  for (const group of structures.values()) for (const entry of Object.values(group)) used.add(entry.packs[0]);
  const usedArchives = new Set(bundles.filter(pack => used.has(pack.reference)).map(pack => pack.archive));
  for (const archive of lootTables.keys()) usedArchives.add(archive);
  const recipes = new Map<number, string[]>();
  for (const [archive, files] of recipeFiles) {
    const lines = [...new Set(files.flatMap(file => readRecipes(file, itemTags)).map(packRecipe))];
    if (!lines.length) continue;
    recipes.set(archive, lines);
    usedArchives.add(archive);
  }
  const interfaces = new Map<number, PackUi>();
  for (const [index, pack] of bundles.entries()) {
    const uiFiles = [...pack.files.keys()].filter(path => /^ui\/.+\.json$/i.test(path));
    const paths = [...new Set([...pack.files.keys()].filter(path => /^textures\/.+\.(?:png|tga)$/i.test(path)).map(path => path.replace(/\.\w+$/, "")))];
    const cache = new Map<string, Promise<{ pixels: ReturnType<typeof decodeTexture>; slice?: unknown; png?: Uint8Array } | undefined>>();
    const texture = (path: string) => {
      let pending = cache.get(path);
      if (!pending) cache.set(path, pending = (async () => {
        const png = await pack.files.get(path + ".png")?.();
        const bytes = png ?? await pack.files.get(path + ".tga")?.();
        if (!bytes) return;
        try { return { pixels: decodeTexture(bytes), ...(png ? { png } : {}), ...(pack.files.has(path + ".json") ? { slice: await readJson(pack, path + ".json") } : {}) }; } catch { /* Unsupported or corrupt image. */ }
      })());
      return pending;
    };
    const pictures = await readPictures(paths, texture);
    const relatives = bundles.filter(other => other.archive === pack.archive);
    const text = Object.fromEntries(locales.map(locale => [locale, Object.assign({}, ...relatives.map(other => other.language[locale]), pack.language[locale])])) as Record<typeof locales[number], Record<string, string>>;
    let found: Awaited<ReturnType<typeof readStations>> = { stations: [], art: {} };
    // Screens are only an extra: whatever they contain, the pack's items must still be imported.
    if (uiFiles.length) try {
      found = await readStations({ files: await Promise.all(uiFiles.map(async path => ({ path, data: await readJson(pack, path) }))), texture, textures: paths, text, ids: new Set(Object.values(catalog).filter(entry => entry.kind !== "entity").map(entry => entry.id)), prefix: `${index}_` });
    } catch { /* Not laid out in a way this reads. */ }
    if (!found.stations.length && !Object.keys(pictures).length) continue;
    const known = interfaces.get(pack.archive);
    interfaces.set(pack.archive, mergeUi([...(known ? [known] : []), { ...found, pictures }]));
    if (found.stations.length) usedArchives.add(pack.archive);
  }
  const references = new Map<number, PackReference[]>();
  for (const pack of bundles) references.set(pack.archive, [...(references.get(pack.archive) ?? []), pack.reference]);
  for (const own of catalogs.values()) resolveCompanions(own);
  return { catalog: linkLootTables(resolveCompanions(catalog), lootTables.values()), usedArchives, catalogs, references, structures, lootTables, recipes, interfaces };
}

function pngDataUrl(png: Uint8Array) {
  let binary = "";
  for (const byte of png) binary += String.fromCharCode(byte);
  return "data:image/png;base64," + btoa(binary);
}

export async function readMainPack(...archives: Archive[]): Promise<ItemNames> {
  return importedNames(await readMainPackCatalog(archives));
}

export function importedNames(resources: ImportedResources): ItemNames {
  return Object.fromEntries(Object.entries(resources).map(([key, entry]) => [key, entry.names]));
}

export type ImportedPack = {
  id: string;
  name: string;
  kind: "main" | "addon";
  importedAt: number;
  resources: ImportedResources;
  structures: Structures;
  lootTables?: LootIndex;
  /** Recipes of the pack, one line each (recipeSource.ts). Missing from packs imported before 1.10. */
  recipes?: string[];
  /** Whether the pack came with machine pages or interface pictures; they are kept in a table of their own (packUi). Missing from packs imported before 1.11.1. */
  ui?: boolean;
  references?: PackReference[];
};
export type PackCatalog = { packs: ImportedPack[]; legacyAddons: string[]; removedIds: string[] };

export function mergePackResources(packs: ImportedPack[]): ImportedResources {
  const merged: ImportedResources = {};
  for (const pack of packs) for (const [key, resource] of Object.entries(pack.resources)) {
    merged[key] = { ...withCompanionStatus(resource, merged[key]), names: { ...merged[key]?.names, ...resource.names } };
    delete merged[key].lootTables; // Rebuild from the active pack indexes below.
  }
  for (const pack of packs) for (const entry of Object.values(pack.structures ?? {})) {
    merged["structure:" + entry.id] = { ...entry, kind: "structure" };
  }
  // RP-only companion archives may be removed independently: never retain their UUIDs or cached artwork.
  const owned = new Set(packs.flatMap(pack => pack.references ?? []).map(ref => ref.uuid ?? ref.name));
  if (packs.length && packs.every(pack => pack.references)) for (const [key, resource] of Object.entries(merged)) {
    const refs = resource.packs.filter(ref => owned.has(ref.uuid ?? ref.name));
    merged[key] = refs.length === resource.packs.length ? resource : { ...resource, packs: refs, icon: undefined };
  }
  return linkLootTables(resolveCompanions(merged), packs.map(pack => pack.lootTables ?? {}));
}

/** The game itself has these, so they stay after an add-on that changed them is removed. */
export const isVanillaKey = (key: string) => /^(?:(?:entity|biome|dimension):)?minecraft:/.test(key);

export async function readStoredCatalog(blob?: Blob) {
  const values = blob ? fields(await blob.text().then(text => JSON.parse(text)).catch(() => ({}))) : {};
  let packs: ImportedPack[];
  let legacyAddons: string[];
  if (Array.isArray(values.packs)) {
    packs = values.packs as ImportedPack[];
    legacyAddons = Array.isArray(values.legacyAddons) ? values.legacyAddons as string[] : [];
  } else {
    const resources = Object.fromEntries(Object.entries(values).filter((entry): entry is [string, ImportedResource] =>
      typeof fields(entry[1]).id === "string" && Array.isArray(fields(entry[1]).packs)));
    const names = Array.isArray(values.packFiles) ? values.packFiles.filter((name): name is string => typeof name === "string")
      : [...new Set(Object.values(resources).map(resource => resource.packs[0]?.name).filter(Boolean))];
    packs = names.length ? [{ id: "legacy-main", name: names[0], kind: "main", importedAt: 0, resources, structures: {},
      references: [...new Map(Object.values(resources).flatMap(resource => resource.packs).map(ref => [ref.uuid ?? ref.name, ref])).values()],
    }] : [];
    legacyAddons = names.slice(1);
  }
  const removedIds = Array.isArray(values.removedIds) ? values.removedIds.filter((id): id is string => typeof id === "string" && !isVanillaKey(id)) : [];
  return { needsUpgrade: !!blob && !Array.isArray(values.packs), packs, legacyAddons, removedIds, resources: mergePackResources(packs), packFiles: [...packs.map(pack => pack.name), ...legacyAddons] };
}

export async function readStoredResources(blob?: Blob): Promise<ImportedResources> {
  return (await readStoredCatalog(blob)).resources;
}

export async function readStoredItemNames(blob?: Blob): Promise<ItemNames> {
  if (!blob) return {};
  try {
    const parsed = JSON.parse(await blob.text());
    return Object.fromEntries(Object.entries(parsed).flatMap(([id, names]) => {
      if (!isItemIdentifier(id) || !names || typeof names !== "object") return [];
      const entry = names as Record<string, unknown>;
      return [[id, Object.fromEntries(locales.flatMap(locale => typeof entry[locale] === "string" ?
        [[locale, cleanItemName(entry[locale])]] : []))]];
    }));
  } catch {
    return {};
  }
}
