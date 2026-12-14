import baseline from "../i18n/legacyNames.json";
export type OfficialEntry = { key?: string; en_US?: string; zh_CN?: string; block?: boolean; technical?: boolean };
export type OfficialCatalog = { items: Record<string, OfficialEntry>; entities: Record<string, OfficialEntry> };

const technicalIds = new Set([
  "air", "disc_press", "unknown", "border_block", "chemistry_table", "chemical_heat", "compound", "element_constructor", "allow",
  "deny", "invisible_bedrock", "moving_block", "piston_arm_collision", "sticky_piston_arm_collision",
  "wall_sign", "standing_sign", "candle_cake", "bamboo_sapling", "unlit_redstone_torch", "structure_void", "reserved6", "camera", "info_update", "info_update2",
  "glow_stick", "material_reducer", "lab_table", "underwater_torch", "bleach", "medicine", "hard_glass", "hard_glass_pane",
  "hard_stained_glass", "hard_stained_glass_pane", "ice_bomb", "balloon", "rapid_fertilizer", "super_fertilizer",
  "sparkler", "compound_creator", "colored_torch", "pistonarmcollision", "stickypistonarmcollision",
]);

export function isTechnicalItem(id: string) {
  if (!id.startsWith("minecraft:")) return false;
  const name = id.slice("minecraft:".length);
  return technicalIds.has(name) ||
    /^(?:lit_|double_.*slab$|element_|underwater_tnt$|hard_.*glass|colored_torch_|sparkler_)|(?:^|_)(?:double_(?:.*_)?slab|wall_sign|standing_sign|wall_hanging_sign|wall_banner|standing_banner|hard_stained_glass(?:_pane)?)$|_crop$/.test(name);
}

export const vanillaEntityOverrides: Record<string, OfficialEntry> = {
  "minecraft:villager": { technical: true },
  "minecraft:zombie_villager": { technical: true },
  "minecraft:villager_v2": { technical: false, en_US: "Villager", zh_CN: baseline.villager },
  "minecraft:zombie_villager_v2": { technical: false, en_US: "Zombie Villager", zh_CN: baseline.zombieVillager },
  "minecraft:frostbite": { en_US: "Frostbite", zh_CN: baseline.frostbite },
  "minecraft:agent": { technical: true },
  "minecraft:npc": { technical: true },
};

export function isTechnicalEntity(groups: Record<string, unknown>[]) {
  // A zero-sized collision box alone does not make a living entity technical.
  return !groups.some(components => Object.hasOwn(components, "minecraft:health")) ||
    groups.some(components => Object.hasOwn(components, "minecraft:projectile"));
}
