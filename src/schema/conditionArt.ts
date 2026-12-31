import { enchantIcon } from "./enchant";
import { storedIcon } from "./energy";
import { mainBlock } from "./structureShape";
import type { Condition } from "./quest";

export const dimensionItems: Record<string, string> = {
  "minecraft:overworld": "minecraft:grass_block",
  "minecraft:nether": "minecraft:netherrack",
  "minecraft:the_end": "minecraft:end_stone",
};

export function dimensionItem(id: string) {
  return dimensionItems[id] ?? "minecraft:obsidian";
}

export function biomeItem(id: string) {
  if (/nether|hell|crimson|warped|basalt|soul_sand/.test(id)) return "minecraft:netherrack";
  if (/the_end|end_/.test(id)) return "minecraft:end_stone";
  if (/snow|frozen|ice/.test(id)) return "minecraft:snow";
  if (/desert|beach|badlands/.test(id)) return "minecraft:sand";
  if (/ocean|river/.test(id)) return "minecraft:water_bucket";
  return "minecraft:grass_block";
}

export const representativeTextures: Record<string, string> = {
  "minecraft:grass_block": "textures/blocks/grass_top",
  "minecraft:netherrack": "textures/blocks/netherrack",
  "minecraft:end_stone": "textures/blocks/end_stone",
  "minecraft:snow": "textures/blocks/snow",
  "minecraft:glass_bottle": "textures/items/potion_bottle_empty",
};

export const spawnEggTextures = Object.fromEntries(
  ["zombie", "skeleton", "creeper", "spider", "cow", "pig", "chicken", "sheep", "enderman", "villager"]
    .map(name => [`minecraft:${name}_spawn_egg`, `textures/items/spawn_eggs/spawn_egg_${name}`]),
);

/** Stands for any multiblock machine. */
export const MULTIBLOCK_ICON = "minecraft:blast_furnace";

export function conditionIconItem(condition: Condition): string | undefined {
  return condition.type === "breed" ? "minecraft:wheat"
    : condition.type === "tame" ? "minecraft:bone"
    : condition.type === "kill" ? "minecraft:iron_sword"
    : condition.type === "collect" || condition.type === "use_item" ? condition.itemId
    : condition.type === "break_block" || condition.type === "place_block" || condition.type === "nearby_block" ? condition.blockId
    : condition.type === "enchanted_item" ? enchantIcon(condition)
    : condition.type === "nearby_energy" ? condition.blockId ?? storedIcon(condition)
    : condition.type === "active_multiblock" ? condition.blockId ?? MULTIBLOCK_ICON
    : condition.type === "build_structure" ? mainBlock(condition) ?? "minecraft:brick_block"
    : condition.type === "enter_structure" ? "minecraft:compass"
    : condition.type === "reach_dimension" || condition.type === "reach_area" ? dimensionItem(condition.dimensionId)
    : condition.type === "reach_biome" ? biomeItem(condition.biomeId)
    : condition.type === "reach_height" ? "minecraft:elytra"
    : condition.type === "has_tag" ? "minecraft:name_tag"
    : condition.type === "scoreboard" ? "minecraft:oak_sign"
    : condition.type === "script_event" ? "minecraft:command_block"
    : undefined;
}
