// Reads Mojang/bedrock-samples and writes the entity family and loot table catalogs the editor offers.
// Usage: node scripts/official-families-loot.mjs <bedrock-samples>
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

const root = process.argv[2];
if (!root) throw Error("Usage: node scripts/official-families-loot.mjs <bedrock-samples>");
const bp = join(root, "behavior_pack");
const strip = text => text.replace(/^\uFEFF/, "").replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s ?? "");

const families = {};
function walk(node, id) {
  if (Array.isArray(node)) return node.forEach(child => walk(child, id));
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    if (key === "minecraft:type_family") for (const family of value.family ?? []) (families[family] ??= new Set()).add(id);
    else walk(value, id);
  }
}
for (const file of (await readdir(join(bp, "entities"))).sort()) {
  const entity = JSON.parse(strip(await readFile(join(bp, "entities", file), "utf8")))["minecraft:entity"];
  walk(entity, entity.description.identifier);
}
// Families a kill condition can match: those with a living member (not a projectile, vehicle or block-like entity).
const objects = new Set(["projectile", "inanimate", "minecart", "boat", "lightning", "tnt", "actor"].flatMap(name => [...families[name] ?? []]));
const living = new Set(Object.values(families).flatMap(set => [...set]).filter(id => !objects.has(id)));
// Families that group several entities, or a variant of one, need their own name; the rest use their entity's.
const names = {
  adult_piglin: ["Adult piglin", "成年猪灵"], animal: ["Animal", "动物"], aquatic: ["Aquatic", "水生生物"],
  armorer: ["Armorer", "盔甲匠"], arthropod: ["Arthropod", "节肢生物"], artisan: ["Artisan", "工匠"],
  baby_piglin: ["Baby piglin", "幼年猪灵"], baby_turtle: ["Baby turtle", "幼年海龟"], baby_undead: ["Baby undead", "幼年亡灵"],
  baby_zombie_pigman: ["Baby zombified piglin", "幼年僵尸猪灵"], blacksmith: ["Blacksmith", "铁匠"], butcher: ["Butcher", "屠夫"],
  cartographer: ["Cartographer", "制图师"], cleric: ["Cleric", "牧师"], farmer: ["Farmer", "农民"], fish: ["Fish", "鱼"],
  fisherman: ["Fisherman", "渔夫"], fletcher: ["Fletcher", "制箭师"], hoglin_adult: ["Adult hoglin", "成年疣猪兽"],
  hoglin_baby: ["Baby hoglin", "幼年疣猪兽"], hoglin_huntable: ["Huntable hoglin", "可狩猎疣猪兽"], husk_rider: ["Husk jockey", "尸壳骑手"],
  illager: ["Illager", "灾厄村民"], leatherworker: ["Leatherworker", "皮匠"], librarian: ["Librarian", "图书管理员"],
  llama: ["Llama", "羊驼"], mob: ["Mob", "生物"], monster: ["Monster", "怪物"], nitwit: ["Nitwit", "傻子"],
  pacified: ["Pacified bee", "平静的蜜蜂"], panda_aggressive: ["Aggressive panda", "好斗的熊猫"],
  parrot_tame: ["Tamed parrot", "驯服的鹦鹉"], parrot_wild: ["Wild parrot", "野生鹦鹉"], peasant: ["Peasant", "农户"],
  piglin: ["Piglin", "猪灵"], piglin_hunter: ["Piglin hunter", "狩猎猪灵"], priest: ["Priest", "神职者"],
  shepherd: ["Shepherd", "牧羊人"], skeleton: ["Skeleton", "骷髅"], squid: ["Squid", "鱿鱼"], stone_mason: ["Mason", "石匠"],
  strider_adult: ["Adult strider", "成年炽足兽"], strider_baby: ["Baby strider", "幼年炽足兽"], toolsmith: ["Toolsmith", "工具匠"],
  undead: ["Undead", "亡灵"], unskilled: ["Unemployed", "无业村民"], villager: ["Villager", "村民"],
  wandering_trader_despawning: ["Departing wandering trader", "即将消失的流浪商人"], weaponsmith: ["Weaponsmith", "武器匠"],
  wither: ["Wither", "凋灵"], zoglin_adult: ["Adult zoglin", "成年僵尸疣猪兽"], zoglin_baby: ["Baby zoglin", "幼年僵尸疣猪兽"],
  zombie: ["Zombie", "僵尸"], zombie_rider: ["Zombie jockey", "僵尸骑手"], zombie_villager: ["Zombie villager", "僵尸村民"],
};
const catalog = JSON.parse(await readFile(new URL("../src/editor/officialCatalog.generated.json", import.meta.url), "utf8")).entities;
const out = {};
for (const family of Object.keys(families).sort()) {
  const members = [...families[family]].filter(id => living.has(id)).sort();
  if (!members.length) continue;
  const entity = members.length === 1 ? catalog[members[0]] : undefined;
  const [en_US, zh_CN] = names[family] ?? [entity?.en_US, entity?.zh_CN];
  if (!en_US || !zh_CN) throw Error(`No name for family ${family}`);
  out[family] = { name: { en_US, zh_CN }, members };
}

async function tables(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await tables(path));
    else if (entry.name.endsWith(".json")) result.push(relative(join(bp, "loot_tables"), path).replaceAll("\\", "/").replace(/\.json$/, ""));
  }
  return result;
}
// Block drops are left out: they are only useful as the block's own drops, not as quest rewards.
const loot = (await tables(join(bp, "loot_tables"))).filter(path => !path.startsWith("blocks/") && path !== "empty").sort();

await writeFile(new URL("../src/skin/officialFamilies.generated.json", import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
await writeFile(new URL("../src/editor/officialLootTables.generated.json", import.meta.url), `${JSON.stringify(loot, null, 1)}\n`);
console.log(`${Object.keys(out).length} families, ${loot.length} loot tables`);
