import baseline from "../i18n/legacyNames.json";
/** Bedrock language keys whose legacy identifiers differ from current resource IDs. */
export const vanillaNameOverrides: Readonly<Record<string, string>> = {
  oak_log: "tile.log.oak.name", spruce_log: "tile.log.spruce.name", birch_log: "tile.log.birch.name",
  jungle_log: "tile.log.jungle.name", acacia_log: "tile.log.acacia.name", dark_oak_log: "tile.log.big_oak.name",
  oak_planks: "tile.planks.oak.name", spruce_planks: "tile.planks.spruce.name", birch_planks: "tile.planks.birch.name",
  jungle_planks: "tile.planks.jungle.name", acacia_planks: "tile.planks.acacia.name", dark_oak_planks: "tile.planks.big_oak.name",
  bamboo_chest_raft: "item.chest_boat.bamboo.name", dark_oak_chest_boat: "item.chest_boat.big_oak.name",
  buried_treasure_map: "item.map.exploration.buried_treasure.name", disc_fragment_5: "item.disc_fragment.name",
  infested_chiseled_stone_bricks: "tile.monster_egg.chiseledbrick.name",
  infested_cracked_stone_bricks: "tile.monster_egg.crackedbrick.name",
  infested_mossy_stone_bricks: "tile.monster_egg.mossybrick.name",
  smooth_quartz: "tile.quartz_block.smooth.name", spawner: "tile.mob_spawner.name",
  cod: "item.fish.name", cod_bucket: "item.bucketFish.name", mutton: "item.muttonRaw.name",
  tropical_fish_bucket: "item.bucketTropical.name", pufferfish_bucket: "item.bucketPuffer.name",
  firework_star_overlay: "item.fireworksCharge.name",
  filled_map: "item.map.name", filled_map_markings: "item.map.name",
  banner: "item.banner.white.name", lodestone_compass: "item.lodestonecompass.name", normal_stone_slab: "tile.stone_slab4.stone.name",
};

const potionEffects: Readonly<Record<string, string>> = {
  water: "emptyPotion", strength: "damageBoost", fire_resistance: "fireResistance",
  harming: "harm", healing: "heal", leaping: "jump", slowness: "moveSlowdown", swiftness: "moveSpeed",
  slow_falling: "slowFalling", night_vision: "nightVision", turtle_master: "turtleMaster",
  water_breathing: "waterBreathing",
};

export function vanillaNameVariant(id: string): { id?: string; key?: string } {
  const potion = /^(?:(splash|lingering)_)?potion(?:_(.*))?$/.exec(id);
  if (potion) {
    const suffix = potion[1] === "lingering" ? ".linger" : potion[1] === "splash" ? ".splash" : "";
    const effect = (potion[2] || "water").replace(/^(long|strong)_/, "");
    return { key: `potion.${potionEffects[effect] ?? effect}${suffix}.name` };
  }
  if (id.startsWith("tipped_arrow_")) return { key: "item.tipped_arrow.name" };
  if (id.startsWith("music_disc_")) return { key: "item.record.name" };
  const frames = /^(clock|recovery_compass|compass|light)_\d+$/.exec(id);
  if (frames) return { id: frames[1] };
  if (id.includes("_wall_")) return { id: id.replace("_wall_", "_") };
  if (/^wall_torch$/.test(id)) return { id: "torch" };
  const base = id.replace(/_(bundle_open_(?:front|back)|pulling_\d|standby|overlay|base|with_eye|filled|open_(?:front|back))$/, (_match, suffix) =>
    suffix.startsWith("bundle_") ? "_bundle" : "");
  if (base !== id) return { id: base };
  if (/^crossbow_(arrow|firework)$/.test(id)) return { id: "crossbow" };
  if (/^grass_block_/.test(id) || id === "snowy_grass_block") return { id: "grass_block" };
  if (/^(active|dormant)_creaking_heart$/.test(id)) return { id: "creaking_heart" };
  if (/^(partially_|mostly_)?hydrated_ghast$/.test(id)) return { id: "dried_ghast" };
  const special: Readonly<Record<string, string>> = {
    attached_melon_stem: "melon_stem", attached_pumpkin_stem: "pumpkin_stem", beetroots: "beetroot",
    big_dripleaf_stem: "big_dripleaf", broken_elytra: "elytra", cave_vines_plant: "cave_vines",
    fishing_rod_cast: "fishing_rod", kelp_plant: "kelp", moist_farmland: "farmland",
    twisting_vines_plant: "twisting_vines", weeping_vines_plant: "weeping_vines",
    waxed_copper_block: "waxed_copper", smooth_stone_double_slab: "smooth_stone_slab",
  };
  return { id: special[id] };
}

// Preserve the editor's established Chinese naming and auto-generated quest ID for oak.
export const vanillaChineseOverrides: Readonly<Record<string, string>> = {
  oak_log: baseline.oakLog,
  oak_planks: baseline.oakPlanks,
};

/** Official Bedrock zh_CN mistranslations overridden across picker, summaries, and in-game details. */
export const ENTITY_NAME_OVERRIDES: Readonly<Record<string, { en_US: string; zh_CN: string }>> = {
  "minecraft:wither_skeleton": { en_US: "Wither Skeleton", zh_CN: baseline.witherSkeleton },
  "minecraft:zombie_villager_v2": { en_US: "Zombie Villager", zh_CN: baseline.zombieVillager },
  "minecraft:zombie_villager": { en_US: "Zombie Villager", zh_CN: baseline.zombieVillager },
};
