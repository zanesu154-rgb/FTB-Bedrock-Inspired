import { LOGICAL_VANILLA, VANILLA_ICONS, resolveForeground } from "./vanilla-icons";
import { publicUrl } from "../publicUrl";

/** Sample quest icon ids drawn with Adrift item sprites. */
export const ADRIFT_ICON_FILE: Record<string, string> = {
  "book": "book.png",
  "wood": "driftwood.png",
  "sword": "guardian_sword.png",
  "fire": "fire_clam.png",
  "portal": "recall_orb.png"
};

/** Item PNGs shipped from the Adrift resource pack, relative to public/skin/items. */
export const ADRIFT_ITEM_FILES: readonly string[] = [
  "andesite_rock.png",
  "blaze_fishing_rod.png",
  "blaze_fishing_rod_cast.png",
  "blue_clam.png",
  "book.png",
  "broken_compass.png",
  "carian_regal_scepter.png",
  "coal_nugget.png",
  "cobblestone_rock.png",
  "cooked_fish/cooked_blue_clam.png",
  "cooked_fish/cooked_dirtfish.png",
  "cooked_fish/cooked_eel.png",
  "cooked_fish/cooked_fire_clam.png",
  "cooked_fish/cooked_glowfish.png",
  "cooked_fish/cooked_goldfish.png",
  "cooked_fish/cooked_gravelfish.png",
  "cooked_fish/cooked_green_clam.png",
  "cooked_fish/cooked_magmafish.png",
  "cooked_fish/cooked_purple_clam.png",
  "cooked_fish/cooked_sandfish.png",
  "cooked_fish/cooked_swordfish.png",
  "cooked_fish/cooked_trout.png",
  "diamond_fishing_rod.png",
  "diamond_fishing_rod_cast.png",
  "diamond_nugget.png",
  "diorite_rock.png",
  "dirtfish.png",
  "dirty_water_bottle.png",
  "diver_helmet.png",
  "diver_mask.png",
  "driftwood.png",
  "eel.png",
  "emerald_nugget.png",
  "fire_clam.png",
  "fish_food.png",
  "flippers.png",
  "glowfish.png",
  "golden_fishing_rod.png",
  "golden_fishing_rod_cast.png",
  "goldfish.png",
  "granite_rock.png",
  "gravelfish.png",
  "green_clam.png",
  "guardian_sword.png",
  "helicopter.png",
  "hooks/diamond_hook.png",
  "hooks/gold_hook.png",
  "hooks/iron_hook.png",
  "hooks/wood_hook.png",
  "iron_fishing_rod.png",
  "iron_fishing_rod_cast.png",
  "magmafish.png",
  "netherite_fishing_rod.png",
  "netherite_fishing_rod_cast.png",
  "old_boot.png",
  "old_shirt.png",
  "plastic_water_bottle.png",
  "potion_bottle_lingering_moveSlowdown.png",
  "potion_bottle_moveSlowdown.png",
  "potion_bottle_splash_moveSlowdown.png",
  "purified_water_bottle.png",
  "purple_clam.png",
  "recall_orb.png",
  "sandfish.png",
  "scrap.png",
  "spawn_eggs/spawn_egg_ancient_salmon.png",
  "spawn_eggs/spawn_egg_bear.png",
  "spawn_eggs/spawn_egg_dirt_fish.png",
  "spawn_eggs/spawn_egg_emerald_salmon.png",
  "spawn_eggs/spawn_egg_gravel_fish.png",
  "spawn_eggs/spawn_egg_jellyfish.png",
  "spawn_eggs/spawn_egg_mutant_guardian.png",
  "spawn_eggs/spawn_egg_obsidian_salmon.png",
  "spawn_eggs/spawn_egg_ore_carp_amethyst.png",
  "spawn_eggs/spawn_egg_ore_carp_copper.png",
  "spawn_eggs/spawn_egg_ore_carp_iron.png",
  "spawn_eggs/spawn_egg_ore_coal_fish.png",
  "spawn_eggs/spawn_egg_ore_diamond_fish.png",
  "spawn_eggs/spawn_egg_ore_gold_fish.png",
  "spawn_eggs/spawn_egg_piranha.png",
  "spawn_eggs/spawn_egg_quartz_salmon.png",
  "spawn_eggs/spawn_egg_sand_fish.png",
  "spawn_eggs/spawn_egg_shark.png",
  "spawn_eggs/spawn_egg_submersible.png",
  "spawn_eggs/spawn_egg_swordfish.png",
  "spawn_eggs/spawn_egg_whale.png",
  "swordfish.png",
  "tipped_arrow_slow.png",
  "treasure_bag.png",
  "treasure_chest.png",
  "trout.png",
  "velvet_saint_sword.png",
  "water_bucket_carp_amethyst.png",
  "water_bucket_carp_copper.png",
  "water_bucket_carp_iron.png",
  "water_bucket_ore_coal.png",
  "water_bucket_ore_diamond.png",
  "water_bucket_ore_gold.png",
  "water_bucket_salmon_ancient.png",
  "water_bucket_salmon_emerald.png",
  "water_bucket_salmon_obsidian.png",
  "water_bucket_salmon_quartz.png",
  "wind_dagger.png",
  "wind_flag_placer.png",
  "wind_sword.png",
  "wooden_fishing_rod.png",
  "wooden_fishing_rod_cast.png"
];

// Engine texture paths with corresponding Mojang PNGs bundled for browser rendering.
const VANILLA_WEB_TEXTURES = new Set([
  ...Object.values(LOGICAL_VANILLA), "textures/items/book_normal",
  "textures/items/coal", "textures/items/diamond", "textures/items/emerald",
  "textures/items/experience_bottle", "textures/items/gold_ingot", "textures/items/iron_ingot",
  "textures/blocks/obsidian",
]);

const bundledVanillaArt = import.meta.glob<string>("../editor/resource-art/**/*.png", { eager: true, query: "?url", import: "default" });

export function vanillaTextureUrl(texture: string): string | undefined {
  if (VANILLA_WEB_TEXTURES.has(texture)) return publicUrl(`skin/vanilla/${texture.split("/").at(-1)}.png`);
  return texture.startsWith("textures/") ? bundledVanillaArt[`../editor/resource-art/${texture.slice("textures/".length)}.png`] : undefined;
}

const FILE_SET = new Set(ADRIFT_ITEM_FILES);

function shippedFile(icon: string): string | null {
  const mapped = ADRIFT_ICON_FILE[icon];
  if (mapped && FILE_SET.has(mapped)) return mapped;
  const bare = icon.includes(":") ? icon.slice(icon.lastIndexOf(":") + 1) : icon;
  if (!/^[\w./-]+$/.test(bare) || bare.split("/").includes("..")) return null;
  const file = bare.endsWith(".png") ? bare : `${bare}.png`;
  return FILE_SET.has(file) ? file : null;
}

/** URL of a real Adrift item texture, or null when this id has no shipped art. */
export function editorIconUrl(icon: string): string | null {
  const asset = resolveForeground(icon, false);
  const vanilla = vanillaTextureUrl(asset.texture);
  if (vanilla) return vanilla;
  if (icon === "minecraft:torch" && asset.local) return publicUrl(asset.local);
  if (VANILLA_ICONS[icon] || LOGICAL_VANILLA[icon]) return null;
  const file = shippedFile(icon);
  return file ? publicUrl(`skin/items/${file}`) : null;
}

/** Built-in item art, unless the player imported a replacement image. */
export function shownIcon(icon: string, imported?: string | null): string | null {
  if (imported) return imported;
  return editorIconUrl(icon);
}

/** Icon ids the picker can offer without pointing at a missing file. */
export function editorIconChoices(): string[] {
  const names = ADRIFT_ITEM_FILES.map((file) => file.replace(/\.png$/, ""));
  return [...new Set([...Object.keys(ADRIFT_ICON_FILE), ...names])].sort();
}
