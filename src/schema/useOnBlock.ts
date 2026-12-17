import type { ImportedResources } from "../editor/mainPack";
import { conditionTargets } from "./anyOf";
import type { Condition } from "./quest";

const useComponents = ["use_modifiers", "food", "throwable", "shooter", "cooldown", "use_animation",
  "block_placer", "entity_placer", "wearable", "projectile", "record", "camera"];
export function hasUseComponent(components: Record<string, unknown>) {
  return useComponents.some(key => Object.hasOwn(components, "minecraft:" + key));
}

// These actions can complete without an interaction with a solid block.
const unreliable = new Set(`bow crossbow trident snowball egg ender_pearl wind_charge experience_bottle
splash_potion lingering_potion potion fishing_rod apple golden_apple enchanted_golden_apple bread carrot
golden_carrot potato baked_potato poisonous_potato beetroot beetroot_soup dried_kelp mushroom_stew
rabbit_stew suspicious_stew melon_slice sweet_berries glow_berries chorus_fruit cookie pumpkin_pie
porkchop cooked_porkchop beef cooked_beef cod cooked_cod salmon cooked_salmon tropical_fish pufferfish
chicken cooked_chicken mutton cooked_mutton rabbit cooked_rabbit rotten_flesh spider_eye honey_bottle
bucket water_bucket lava_bucket milk_bucket powder_snow_bucket`.split(/\s+/));

const needsTool = new Set(`stone cobblestone deepslate cobbled_deepslate netherrack obsidian crying_obsidian
blackstone granite diorite andesite sandstone end_stone bricks stone_bricks iron_block gold_block
diamond_block emerald_block copper_block ancient_debris`.split(/\s+/));

export function toolWarnings(condition: Condition, resources?: ImportedResources) {
  const ids = conditionTargets(condition);
  if (condition.type === "use_item") {
    if (condition.when?.onBlock) {
      return ids.some(id => id.startsWith("minecraft:") && unreliable.has(id.slice(10))) ? ["ui.tool.unreliable"] : [];
    }
    return ids.some(id => !id.startsWith("minecraft:") && resources?.[id]?.hasUseComponent === false) ? ["ui.tool.noUse"] : [];
  }
  if (condition.type === "break_block") {
    const held = condition.when?.held;
    if (held?.empty && !held.itemIds?.length && !held.itemTag &&
        ids.some(id => id.startsWith("minecraft:") && (needsTool.has(id.slice(10)) || id.endsWith("_ore")))) return ["ui.tool.drop"];
  }
  return [];
}
