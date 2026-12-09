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
  name: { en_US: string; zh_CN: string };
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
    name: { en_US: "Any Log", zh_CN: "任意原木" },
    kinds: ["item", "block"],
    tag: "minecraft:logs",
    members: [...WOODS.map(wood => mc(`${wood}_log`)), mc("crimson_stem"), mc("warped_stem")],
  },
  {
    id: "planks",
    name: { en_US: "Any Planks", zh_CN: "任意木板" },
    kinds: ["item", "block"],
    tag: "minecraft:planks",
    members: [...WOODS.map(wood => mc(`${wood}_planks`)), mc("crimson_planks"), mc("warped_planks"), mc("bamboo_planks")],
  },
  {
    id: "wool",
    name: { en_US: "Any Wool", zh_CN: "任意羊毛" },
    kinds: ["item", "block"],
    tag: "minecraft:wool",
    members: COLORS.map(color => mc(`${color}_wool`)),
  },
  {
    id: "stone_materials",
    name: { en_US: "Any Stone Material", zh_CN: "任意石质材料" },
    kinds: ["item", "block"],
    tag: "minecraft:stone_crafting_materials",
    members: [mc("cobblestone"), mc("cobbled_deepslate"), mc("blackstone")],
  },
  {
    id: "ores",
    name: { en_US: "Any Ore", zh_CN: "任意矿石" },
    kinds: ["block"],
    members: [
      ...["coal", "iron", "copper", "gold", "redstone", "lapis", "diamond", "emerald"].flatMap(ore => [mc(`${ore}_ore`), mc(`deepslate_${ore}_ore`)]),
      mc("lit_redstone_ore"), mc("lit_deepslate_redstone_ore"), mc("nether_gold_ore"), mc("quartz_ore"), mc("ancient_debris"),
    ],
  },
  {
    id: "saplings",
    name: { en_US: "Any Sapling", zh_CN: "任意树苗" },
    kinds: ["item", "block"],
    members: [...WOODS.filter(wood => wood !== "mangrove").map(wood => mc(`${wood}_sapling`)), mc("mangrove_propagule")],
  },
  {
    id: "flowers",
    name: { en_US: "Any Flower", zh_CN: "任意花" },
    kinds: ["item", "block"],
    members: [
      "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "red_tulip", "orange_tulip", "white_tulip",
      "pink_tulip", "oxeye_daisy", "cornflower", "lily_of_the_valley", "wither_rose", "torchflower",
      "sunflower", "lilac", "rose_bush", "peony",
    ].map(mc),
  },
  {
    id: "dyes",
    name: { en_US: "Any Dye", zh_CN: "任意染料" },
    kinds: ["item"],
    members: COLORS.map(color => mc(`${color}_dye`)),
  },
];

/** Representative entities shown as a carousel for "kill entity family" conditions. */
export const ENTITY_FAMILY_ART: Record<string, { name: { en_US: string; zh_CN: string }; members: readonly string[] }> = {
  monster: { name: { en_US: "Monster", zh_CN: "怪物" }, members: ["zombie", "skeleton", "creeper", "spider", "enderman", "witch"].map(mc) },
  undead: { name: { en_US: "Undead", zh_CN: "亡灵" }, members: ["zombie", "skeleton", "husk", "stray", "drowned", "wither_skeleton", "zombie_villager_v2", "phantom"].map(mc) },
  arthropod: { name: { en_US: "Arthropod", zh_CN: "节肢" }, members: ["spider", "cave_spider", "silverfish", "endermite", "bee"].map(mc) },
  animal: { name: { en_US: "Animal", zh_CN: "动物" }, members: ["cow", "pig", "sheep", "chicken", "rabbit"].map(mc) },
  illager: { name: { en_US: "Illager", zh_CN: "灾厄村民" }, members: ["pillager", "vindicator", "evocation_illager"].map(mc) },
  zombie: { name: { en_US: "Zombie", zh_CN: "僵尸" }, members: ["zombie", "husk", "drowned", "zombie_villager_v2"].map(mc) },
  skeleton: { name: { en_US: "Skeleton", zh_CN: "骷髅" }, members: ["skeleton", "stray", "wither_skeleton", "bogged"].map(mc) },
  villager: { name: { en_US: "Villager", zh_CN: "村民" }, members: ["villager_v2", "wandering_trader"].map(mc) },
  player: { name: { en_US: "Player", zh_CN: "玩家" }, members: [] },
  mob: { name: { en_US: "Mob", zh_CN: "生物" }, members: ["zombie", "cow", "skeleton", "pig", "creeper", "sheep"].map(mc) },
};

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
