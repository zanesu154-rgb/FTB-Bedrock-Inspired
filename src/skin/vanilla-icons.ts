import { spawnEggTextures } from "../schema/conditionArt";
import type { SkinId } from "./frames";
import { ACTIVE } from "../export/contract";
import { GENERATED_VANILLA_ICONS } from "./vanilla-icons.generated";

/** Logical quest icons used by the sample, drawn with vanilla paths inside JSON UI. */
export const LOGICAL_VANILLA: Record<string, string> = {
  book: "textures/items/book_written",
  wood: "textures/blocks/planks_oak",
  sword: "textures/items/iron_sword",
  fire: "textures/items/blaze_powder",
  portal: "textures/items/ender_pearl",
};

const RELEASE_ALIASES: Record<string, string> = {
  book: "minecraft:book", wood: "minecraft:oak_planks", sword: "minecraft:iron_sword",
  fire: "minecraft:blaze_powder", portal: "minecraft:ender_pearl",
  "minecraft:redstone_wire": "minecraft:redstone",
  "minecraft:magma": "minecraft:magma_block",
};

export function releaseIdFor(icon: string) {
  return Object.hasOwn(RELEASE_ALIASES, icon) ? RELEASE_ALIASES[icon]
    : /^minecraft:[a-z0-9_]+$/.test(icon) ? icon : undefined;
}

const COMMON_VANILLA_ICONS: Record<string, string> = {
  "minecraft:book": "textures/items/book_normal",
  "minecraft:written_book": "textures/items/book_written",
  "minecraft:oak_planks": "textures/blocks/planks_oak",
  "minecraft:iron_sword": "textures/items/iron_sword",
  "minecraft:torch": "textures/items/torch_on",
  "minecraft:coal": "textures/items/coal",
  "minecraft:end_stone": "textures/blocks/end_stone",
  "minecraft:snow": "textures/blocks/snow",
  "minecraft:netherrack": "textures/blocks/netherrack",
  "minecraft:compass": "textures/items/compass_item",
  "minecraft:apple": "textures/items/apple",
  "minecraft:golden_carrot": "textures/items/carrot_golden",
  "minecraft:diamond": "textures/items/diamond",
  "minecraft:emerald": "textures/items/emerald",
  "minecraft:redstone": "textures/items/redstone_dust",
  "minecraft:redstone_wire": "textures/items/redstone_dust",
  "minecraft:magma": "textures/tzgq/icons/magma_block",
  "minecraft:magma_block": "textures/tzgq/icons/magma_block",
  "minecraft:stick": "textures/items/stick",
  "minecraft:cobblestone": "textures/blocks/cobblestone",
  "minecraft:stone": "textures/blocks/stone",
  "minecraft:dirt": "textures/blocks/dirt",
  "minecraft:oak_log": "textures/blocks/log_oak",
  "minecraft:crafting_table": "textures/blocks/crafting_table_front",
  "minecraft:brick_block": "textures/blocks/brick",
  "minecraft:blast_furnace": "textures/blocks/blast_furnace_front_off",
  "minecraft:furnace": "textures/blocks/furnace_front_off",
  "minecraft:chest": "textures/blocks/chest_front",
  "minecraft:glass": "textures/blocks/glass",
  "minecraft:obsidian": "textures/blocks/obsidian",
  "minecraft:ender_pearl": "textures/items/ender_pearl",
  "minecraft:blaze_powder": "textures/items/blaze_powder",
  "minecraft:arrow": "textures/items/arrow",
  "minecraft:bow": "textures/items/bow_standby",
  "minecraft:bread": "textures/items/bread",
  "minecraft:cooked_beef": "textures/items/beef_cooked",
  "minecraft:bucket": "textures/items/bucket_empty",
  "minecraft:iron_ingot": "textures/items/iron_ingot",
  "minecraft:gold_ingot": "textures/items/gold_ingot",
  "minecraft:diamond_pickaxe": "textures/items/diamond_pickaxe",
  "minecraft:shears": "textures/items/shears",
  "minecraft:string": "textures/items/string",
  "minecraft:feather": "textures/items/feather",
  "minecraft:gunpowder": "textures/items/gunpowder",
  "minecraft:bone": "textures/items/bone",
  "minecraft:rotten_flesh": "textures/items/rotten_flesh",
  "minecraft:spider_eye": "textures/items/spider_eye",
  "minecraft:sand": "textures/blocks/sand",
  "minecraft:gravel": "textures/blocks/gravel",
  "minecraft:water_bucket": "textures/items/bucket_water",
  "minecraft:lava_bucket": "textures/items/bucket_lava",
  "minecraft:flint_and_steel": "textures/items/flint_and_steel",
  "minecraft:clock": "textures/items/clock_item",
  "minecraft:elytra": "textures/items/elytra",
  "minecraft:totem_of_undying": "textures/items/totem",
  "minecraft:nether_star": "textures/items/nether_star",
  "minecraft:ender_eye": "textures/items/ender_eye",
  "minecraft:experience_bottle": "textures/items/experience_bottle",
  "minecraft:oak_sapling": "textures/blocks/sapling_oak",
  "minecraft:wheat": "textures/items/wheat",
  "minecraft:wheat_seeds": "textures/items/seeds_wheat",
  "minecraft:name_tag": "textures/items/name_tag",
  "minecraft:oak_sign": "textures/items/sign",
  "minecraft:command_block": "textures/blocks/command_block_front_mipmap",
  "minecraft:lead": "textures/items/lead",
  "minecraft:iron_pickaxe": "textures/items/iron_pickaxe",
  "minecraft:iron_chestplate": "textures/items/iron_chestplate",
  "minecraft:enchanted_book": "textures/items/book_enchanted",
  "minecraft:grass_block": "textures/blocks/grass_side_carried",
};

export const VANILLA_ICONS: Record<string, string> = { ...spawnEggTextures, ...COMMON_VANILLA_ICONS, ...GENERATED_VANILLA_ICONS };

export function foregroundTexture(icon: string): string {
  if (icon.includes(":")) return VANILLA_ICONS[icon] ?? `textures/items/${icon.slice(icon.indexOf(":") + 1)}`;
  return LOGICAL_VANILLA[icon] ?? `textures/tzgq/${icon}_${ACTIVE}`;
}

export const PROTOTYPE_ICONS = ["book", "wood", "sword", "fire", "portal"] as const;

export function skinView(id: SkinId, extraIcons: Iterable<string> = [], releaseIcons: Iterable<string> = []) {
  return {
    id,
    icons: new Set<string>([...PROTOTYPE_ICONS, ...extraIcons]),
    vanilla: new Set([...Object.keys(VANILLA_ICONS), ...releaseIcons]),
  };
}

export function prototypeSkin(extraIcons: Iterable<string> = []) {
  return skinView("prototype", extraIcons);
}

/** The pack uses the engine texture ID. The editor can supply local artwork for IDs
 *  that Minecraft resolves from its own resource packs. */
export function resolveForeground(icon: string, uploaded: boolean) {
  const texture = !uploaded && icon === "minecraft:torch" ? "textures/tzgq/vanilla_torch" : uploaded ? `textures/tzgq/${icon}_${ACTIVE}` : foregroundTexture(icon);
  return {
    texture,
    local: texture.startsWith("textures/tzgq/") && !uploaded
      ? `template/Quests_RP/${texture}.png`
      : undefined,
  };
}
