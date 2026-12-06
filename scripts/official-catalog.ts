import { readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { atlasTexture, fields, resourceJson } from "../src/editor/textureAtlas";
import { vanillaChineseOverrides, vanillaNameOverrides, vanillaNameVariant } from "../src/skin/vanillaNameOverrides";
import { parseLang } from "../src/schema/lang";
import { vanillaEntityOverrides, type OfficialCatalog, type OfficialEntry } from "../src/editor/officialCatalog";

export async function readOfficialCatalog(resourcePack: string) {
  const source = dirname(resourcePack);
  const read = async (name: string) => resourceJson(await readFile(join(source, name), "utf8"));
  async function metadata(name: string) {
    const rows = fields(await read(`metadata/vanilladata_modules/mojang-${name}.json`)).data_items;
    if (!Array.isArray(rows)) throw Error(`Missing data_items in mojang-${name}.json`);
    return rows.map(fields).filter((row): row is Record<string, unknown> & { name: string } =>
      typeof row.name === "string" && /^minecraft:[a-z0-9_]+$/.test(row.name));
  }
  const [items, blocks, entities, en, zh] = await Promise.all([
    metadata("items"), metadata("blocks"), metadata("entities"),
    readFile(join(resourcePack, "texts/en_US.lang"), "utf8").then(parseLang),
    readFile(join(resourcePack, "texts/zh_CN.lang"), "utf8").then(parseLang),
  ]);
  const knownItems = new Set(items.map(row => row.name));
  const atlases = await read("resource_pack/textures/item_texture.json");
  const usedKeys = new Set<string>();
  const template = /%\d*\$?[a-z]/i;
  let duplicates = 0;
  const textureAliases: Record<string, string> = {};
  const catalog: OfficialCatalog = { items: {}, entities: {} };
  function entry(id: string, categories: string[], extras: unknown[]): OfficialEntry {
    const bare = id.slice("minecraft:".length);
    const keys = (value: string) => categories.flatMap(category => [
      `${category}.${value}.name`, `${category}.minecraft:${value}.name`, `${category}.${value}`, `${category}.minecraft:${value}`,
    ]);
    const variant = vanillaNameVariant(bare);
    const candidates = [...keys(bare), ...extras, vanillaNameOverrides[bare], variant.key, ...(variant.id ? keys(variant.id) : [])]
      .filter((value): value is string => typeof value === "string");
    const matched = (strings: Record<string, string>) => candidates.find(key => strings[key] && !template.test(strings[key]));
    const english = matched(en), chinese = matched(zh);
    if (english) usedKeys.add(english);
    if (chinese) usedKeys.add(chinese);
    return { key: english ?? chinese, en_US: english ? en[english] : undefined,
      zh_CN: vanillaChineseOverrides[bare] ?? (chinese ? zh[chinese] : undefined) };
  }

  for (const [rows, block] of [[items, false], [blocks, true]] as const) {
    for (const row of rows) {
      const previous = catalog.items[row.name];
      if (previous) duplicates++;
      const serial = row.serialization_id;
      // Only Mojang metadata supplies aliases for texture lookup. Language keys are not IDs.
      if (typeof serial === "string" && /^(?:item|tile)\.[a-z0-9_]+$/.test(serial)) {
        textureAliases[row.name] = serial.slice(serial.indexOf(".") + 1);
      }
      const egg = !block && /^(minecraft:)(.+)_spawn_egg$/.exec(row.name);
      const extras = typeof serial === "string" ? [`${serial}.name`, serial] : [];
      if (egg) extras.unshift(`item.spawn_egg.entity.${egg[2]}.name`);
      const localized = entry(row.name, block ? ["tile", "item"] : ["item", "tile"], extras);
      if (egg) {
        const id = egg[1] + egg[2];
        const entity = { ...entry(id, ["entity"], []), ...vanillaEntityOverrides[id] };
        const english = entity.en_US ?? egg[2].split("_").map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
        localized.en_US ??= `${english} Spawn Egg`;
        localized.zh_CN ??= `${entity.zh_CN ?? english} 刷怪蛋`;
      }
      catalog.items[row.name] = { ...localized, block, en_US: localized.en_US ?? previous?.en_US,
        zh_CN: localized.zh_CN ?? previous?.zh_CN, key: localized.key ?? previous?.key };
    }
  }

  const spawnable = new Set<string>();
  const behavior = join(source, "behavior_pack/entities");
  const definitions = await readdir(behavior).catch(() => []);
  for (const file of definitions.filter(file => file.endsWith(".json"))) {
    const json = fields(await read(`behavior_pack/entities/${file}`));
    const description = fields(fields(json["minecraft:entity"]).description);
    if (description.is_spawnable === true && typeof description.identifier === "string") spawnable.add(description.identifier);
  }
  const clientEntities = new Set<string>();
  for (const file of await readdir(join(resourcePack, "entity")).catch(() => [])) {
    if (!file.endsWith(".json")) continue;
    const json = fields(await read(`resource_pack/entity/${file}`));
    const description = fields(fields(json["minecraft:client_entity"]).description);
    if (Object.keys(fields(description.spawn_egg)).length && typeof description.identifier === "string") clientEntities.add(description.identifier);
  }
  for (const { name } of entities) {
    if (catalog.entities[name]) duplicates++;
    const bare = name.slice("minecraft:".length);
    const spawnEgg = knownItems.has(name + "_spawn_egg") || clientEntities.has(name) || !!atlasTexture(atlases, "spawn_egg_" + bare);
    catalog.entities[name] = { ...entry(name, ["entity"], [`item.spawn_egg.entity.${bare}.name`]),
      technical: !spawnable.has(name) && !spawnEgg, ...vanillaEntityOverrides[name] };
  }
  const discarded = [...new Set([...Object.keys(en), ...Object.keys(zh)])]
    .filter(key => /^(item|tile|entity)\./.test(key) && !usedKeys.has(key)).sort();
  return { catalog, duplicates, discarded, textureAliases };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [resourcePack, output = "src/editor/officialCatalog.generated.json"] = process.argv.slice(2);
  if (!resourcePack) throw Error("Pass the Mojang bedrock-samples/resource_pack directory");
  const { catalog, duplicates, discarded } = await readOfficialCatalog(resourcePack);
  const format = (rows: Record<string, OfficialEntry>) =>
    `{\n${Object.entries(rows).map(([key, row]) => `    ${JSON.stringify(key)}: ${JSON.stringify(row)}`).join(",\n")}\n  }`;
  await writeFile(output, `{\n  "items": ${format(catalog.items)},\n  "entities": ${format(catalog.entities)}\n}\n`);
  console.log(JSON.stringify({ itemAndBlockIds: Object.keys(catalog.items).length, entityIds: Object.keys(catalog.entities).length, duplicates, discarded }));
}
