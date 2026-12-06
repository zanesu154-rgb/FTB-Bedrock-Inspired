export type OfficialEntry = { key?: string; en_US?: string; zh_CN?: string; block?: boolean; technical?: boolean };
export type OfficialCatalog = { items: Record<string, OfficialEntry>; entities: Record<string, OfficialEntry> };

const technicalIds = new Set([
  "air", "border_block", "chemistry_table", "chemical_heat", "compound", "element_constructor", "allow",
  "deny", "invisible_bedrock", "moving_block", "piston_arm_collision", "sticky_piston_arm_collision",
  "wall_sign", "standing_sign", "structure_void", "reserved6", "camera", "info_update", "info_update2",
  "glow_stick", "material_reducer", "lab_table", "underwater_torch", "bleach", "medicine", "hard_glass", "hard_glass_pane",
  "hard_stained_glass", "hard_stained_glass_pane", "ice_bomb", "balloon", "rapid_fertilizer", "super_fertilizer",
  "sparkler", "compound_creator", "colored_torch", "pistonarmcollision", "stickypistonarmcollision",
]);

export function isTechnicalItem(id: string) {
  if (!id.startsWith("minecraft:")) return false;
  const name = id.slice("minecraft:".length);
  return technicalIds.has(name) ||
    /^(?:lit_|double_.*slab$|element_\d+$|underwater_tnt$|colored_torch_|sparkler_)|(?:^|_)(?:double_(?:.*_)?slab|wall_sign|wall_hanging_sign|hard_stained_glass(?:_pane)?)$/.test(name);
}

export const isTechnicalEntityId = (id: string) => /(?:marker|dummy|hitbox|fireball|_head_)/i.test(id);

export function isTechnicalEntity(id: string, spawnable: unknown, spawnEgg: boolean, groups: Record<string, unknown>[]) {
  return (spawnable === false && !spawnEgg) || isTechnicalEntityId(id) ||
    !groups.some(components => Object.hasOwn(components, "minecraft:health")) ||
    groups.some(components => {
      const collision = components["minecraft:collision_box"];
      const box = collision && typeof collision === "object" ? collision as Record<string, unknown> : {};
      return Object.hasOwn(components, "minecraft:projectile") || collision === 0 || box.width === 0 || box.height === 0;
    });
}
