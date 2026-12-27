/** The enchanted item condition (docs/spec/enchanted-item-condition.md). */
export const enchantTargets = ["any", "weapon", "armor", "tool"] as const;
export type EnchantTarget = (typeof enchantTargets)[number];
export type EnchantNeed = { id: string; level: number };
export const MAX_ENCHANTS = 8;
export const MAX_ENCHANT_LEVEL = 255;
export const MAX_ENCHANTED_ITEMS = 64;

const ARMOR = ["helmet", "chestplate", "leggings", "boots"] as const;
const DIGGERS = ["axe", "pickaxe", "shovel", "hoe"] as const;
const MELEE = ["sword", "axe", "mace", "spear"] as const;
const WEAPONS = ["sword", "axe", "mace", "spear", "trident", "bow", "crossbow"] as const;
const TOOLS = [...DIGGERS, "shears", "fishing_rod"] as const;
type Kind = (typeof ARMOR)[number] | (typeof WEAPONS)[number] | (typeof TOOLS)[number] | "elytra" | "shield";
const DURABLE: readonly Kind[] = [...new Set([...ARMOR, ...WEAPONS, ...TOOLS]), "elytra", "shield"];

export const enchantGroups = ["weapon", "armor", "tool", "ranged", "general"] as const;
type Enchant = { group: (typeof enchantGroups)[number]; max: number; on: readonly Kind[] };
const list = (group: Enchant["group"], entries: Record<string, [number, readonly Kind[]]>) =>
  Object.entries(entries).map(([name, [max, on]]) => ["minecraft:" + name, { group, max, on }] as const);

/** Every enchantment of the game, with its highest level in survival and what it goes on. */
export const ENCHANTS: Record<string, Enchant> = Object.fromEntries([
  ...list("weapon", {
    sharpness: [5, ["sword", "axe", "spear"]], smite: [5, MELEE], bane_of_arthropods: [5, MELEE], fire_aspect: [2, ["sword", "mace", "spear"]],
    knockback: [2, ["sword", "spear"]], looting: [3, ["sword", "spear"]], density: [5, ["mace"]], breach: [4, ["mace"]], wind_burst: [3, ["mace"]], lunge: [3, ["spear"]],
  }),
  ...list("armor", {
    protection: [4, ARMOR], fire_protection: [4, ARMOR], blast_protection: [4, ARMOR], projectile_protection: [4, ARMOR], thorns: [3, ARMOR],
    feather_falling: [4, ["boots"]], depth_strider: [3, ["boots"]], frost_walker: [2, ["boots"]], soul_speed: [3, ["boots"]],
    respiration: [3, ["helmet"]], aqua_affinity: [1, ["helmet"]], swift_sneak: [3, ["leggings"]],
  }),
  ...list("tool", {
    efficiency: [5, [...DIGGERS, "shears"]], fortune: [3, DIGGERS], silk_touch: [1, [...DIGGERS, "shears"]], luck_of_the_sea: [3, ["fishing_rod"]], lure: [3, ["fishing_rod"]],
  }),
  ...list("ranged", {
    power: [5, ["bow"]], punch: [2, ["bow"]], flame: [1, ["bow"]], infinity: [1, ["bow"]], multishot: [1, ["crossbow"]], piercing: [4, ["crossbow"]], quick_charge: [3, ["crossbow"]],
    impaling: [5, ["trident"]], loyalty: [3, ["trident"]], riptide: [3, ["trident"]], channeling: [1, ["trident"]],
  }),
  ...list("general", { unbreaking: [3, DURABLE], mending: [1, DURABLE], binding: [1, [...ARMOR, "elytra"]], vanishing: [1, DURABLE] }),
]);
export const enchantIds = Object.keys(ENCHANTS);

/** Of each group an item can have one in survival. */
const EXCLUSIVE = [
  ["sharpness", "smite", "bane_of_arthropods", "density", "breach"], ["protection", "fire_protection", "blast_protection", "projectile_protection"],
  ["fortune", "silk_touch"], ["infinity", "mending"], ["depth_strider", "frost_walker"], ["multishot", "piercing"], ["riptide", "loyalty"], ["riptide", "channeling"],
].map(group => group.map(name => "minecraft:" + name));

export const enchantConflict = (needs: readonly EnchantNeed[]) => EXCLUSIVE.some(group => needs.filter(need => group.includes(need.id)).length > 1);

const KINDS: Record<EnchantTarget, readonly Kind[] | undefined> = { any: undefined, weapon: WEAPONS, armor: ARMOR, tool: TOOLS };

/** What kind of gear a vanilla item is; undefined when unknown, so nothing is claimed about it. */
function kindOf(itemId: string): Kind | undefined {
  const name = /^minecraft:(\w+)$/.exec(itemId)?.[1];
  return name === undefined ? undefined : DURABLE.find(kind => name === kind || name.endsWith("_" + kind));
}

export type EnchantedGear = { target: EnchantTarget; itemId?: string; itemIds?: string[]; itemTag?: string };

/** Whether an enchantment can go on at least one of the chosen items. */
export function enchantFits(id: string, gear: EnchantedGear): boolean {
  const enchant = ENCHANTS[id];
  if (!enchant || gear.itemTag) return true;
  const kinds = gear.itemId ? [gear.itemId, ...gear.itemIds ?? []].map(kindOf) : KINDS[gear.target];
  return !kinds || kinds.some(kind => !kind || enchant.on.includes(kind));
}

export const enchantIcon = ({ target, itemId }: EnchantedGear) => itemId ??
  ({ any: "minecraft:enchanted_book", weapon: "minecraft:iron_sword", armor: "minecraft:iron_chestplate", tool: "minecraft:iron_pickaxe" } as const)[target];

const NUMERALS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
/** Like the game, an enchantment with a single level shows no number. */
export const enchantLevel = ({ id, level }: EnchantNeed) => level === 1 && ENCHANTS[id]?.max === 1 ? "" : NUMERALS[level] ?? String(level);
export const enchantKey = (id: string) => "ui.enchant." + id.replace(/^minecraft:/, "");
