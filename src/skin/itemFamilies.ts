import officialFamilies from "./officialFamilies.generated.json";
import { registered, type SiteLocale } from "../i18n/registry";
import { message } from "../i18n/messages";

function familyName(id: string, namespace = "family") {
  return Object.fromEntries(registered.map(({ id: locale }) => [locale, message(locale, namespace + "." + id)])) as Record<SiteLocale, string>;
}

/**
 * Built-in "same-source" families for any-of conditions.
 *
 * `members` is the explicit list the runtime always matches, so a family works even when a
 * Bedrock tag is missing or changes. `tag` is an item tag that the runtime also checks on
 * item stacks (collect / use_item only), so variants added by later game versions or by other
 * packs still count. Block conditions never rely on tags.
 */
export type ItemFamilyKind = "item" | "block";

export type ItemFamily = {
  id: string;
  name: { en_US: string; zh_CN: string } & Partial<Record<SiteLocale, string>>;
  kinds: readonly ItemFamilyKind[];
  tag?: string;
  members: readonly string[];
};

const COLORS = [
  "white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
  "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black",
] as const;
const WOODS = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak"] as const;
const mc = (name: string) => `minecraft:${name}`;

export const ITEM_FAMILIES: readonly ItemFamily[] = [
  {
    id: "logs",
    name: familyName("logs"),
    kinds: ["item", "block"],
    tag: "minecraft:logs",
    members: [...WOODS.map(wood => mc(`${wood}_log`)), mc("crimson_stem"), mc("warped_stem")],
  },
  {
    id: "planks",
    name: familyName("planks"),
    kinds: ["item", "block"],
    tag: "minecraft:planks",
    members: [...WOODS.map(wood => mc(`${wood}_planks`)), mc("crimson_planks"), mc("warped_planks"), mc("bamboo_planks")],
  },
  {
    id: "wool",
    name: familyName("wool"),
    kinds: ["item", "block"],
    tag: "minecraft:wool",
    members: COLORS.map(color => mc(`${color}_wool`)),
  },
  {
    id: "stone_materials",
    name: familyName("stone_materials"),
    kinds: ["item", "block"],
    tag: "minecraft:stone_crafting_materials",
    members: [mc("cobblestone"), mc("cobbled_deepslate"), mc("blackstone")],
  },
  {
    id: "ores",
    name: familyName("ores"),
    kinds: ["block"],
    members: [
      ...["coal", "iron", "copper", "gold", "redstone", "lapis", "diamond", "emerald"].flatMap(ore => [mc(`${ore}_ore`), mc(`deepslate_${ore}_ore`)]),
      mc("lit_redstone_ore"), mc("lit_deepslate_redstone_ore"), mc("nether_gold_ore"), mc("quartz_ore"), mc("ancient_debris"),
    ],
  },
  {
    id: "saplings",
    name: familyName("saplings"),
    kinds: ["item", "block"],
    members: [...WOODS.filter(wood => wood !== "mangrove").map(wood => mc(`${wood}_sapling`)), mc("mangrove_propagule")],
  },
  {
    id: "flowers",
    name: familyName("flowers"),
    kinds: ["item", "block"],
    members: [
      "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "red_tulip", "orange_tulip", "white_tulip",
      "pink_tulip", "oxeye_daisy", "cornflower", "lily_of_the_valley", "wither_rose", "torchflower",
      "sunflower", "lilac", "rose_bush", "peony",
    ].map(mc),
  },
  {
    id: "dyes",
    name: familyName("dyes"),
    kinds: ["item"],
    members: COLORS.map(color => mc(`${color}_dye`)),
  },
];

/** Entity families of the vanilla behavior pack with their living members (scripts/official-families-loot.mjs). */
type EntityFamilies = Record<string, { name: Record<SiteLocale, string>; members: readonly string[] }>;
export const OFFICIAL_ENTITY_FAMILIES: EntityFamilies = Object.fromEntries(
  Object.entries(officialFamilies).map(([id, { members }]) => [id, { name: familyName(id, "entityFamily"), members }]),
);

/** Members shown first in a family's carousel, where the alphabetical order would pick obscure ones. */
const CAROUSEL_LEAD: Record<string, readonly string[]> = {
  monster: ["zombie", "skeleton", "creeper", "spider", "enderman", "witch"].map(mc),
  undead: ["zombie", "skeleton", "husk", "stray", "drowned", "wither_skeleton", "zombie_villager_v2", "phantom"].map(mc),
  arthropod: ["spider", "cave_spider", "silverfish", "endermite", "bee"].map(mc),
  mob: ["zombie", "cow", "skeleton", "pig", "creeper", "sheep"].map(mc),
  zombie: ["zombie", "husk", "drowned", "zombie_villager_v2"].map(mc),
  skeleton: ["skeleton", "stray", "wither_skeleton", "bogged"].map(mc),
};
/** Old entity ids the game no longer spawns; their _v2 successors stand in for them. */
const LEGACY = new Set(["villager", "zombie_villager"].map(mc));
const CAROUSEL_MAX = 8;

/** Entity families with their display name and the entities shown as a carousel for "kill family" conditions. */
export const ENTITY_FAMILY_ART: EntityFamilies =
  Object.fromEntries(Object.entries(OFFICIAL_ENTITY_FAMILIES).map(([id, { name, members }]) => {
    const current = members.filter(member => !LEGACY.has(member) || !members.includes(`${member}_v2`));
    const lead = (CAROUSEL_LEAD[id] ?? []).filter(member => current.includes(member));
    return [id, { name, members: [...new Set([...lead, ...current])].slice(0, CAROUSEL_MAX) }];
  }));

export function itemFamily(id: string | undefined): ItemFamily | undefined {
  return id ? ITEM_FAMILIES.find(family => family.id === id) : undefined;
}

export function familiesFor(kind: ItemFamilyKind): ItemFamily[] {
  return ITEM_FAMILIES.filter(family => family.kinds.includes(kind));
}

/** Built-in families of this kind that contain the id (e.g. oak log → any log). */
export function familiesContaining(id: string, kind: ItemFamilyKind): ItemFamily[] {
  return familiesFor(kind).filter(family => family.members.includes(id));
}
