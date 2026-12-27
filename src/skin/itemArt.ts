import { BTB_CHECK, BTB_CLOSE } from "./btb";
import { LOGICAL_VANILLA, VANILLA_ICONS, resolveForeground } from "./vanilla-icons";
import { potionTexture } from "../schema/potions";
import { publicUrl } from "../publicUrl";

// Engine texture paths with corresponding Mojang PNGs bundled for browser rendering.
const VANILLA_WEB_TEXTURES = new Set([
  BTB_CLOSE, BTB_CHECK, "textures/ui/realms_red_x", "textures/ui/redX1",
  "textures/ui/timer", "textures/ui/refresh", "textures/ui/refresh_hover", "textures/ui/aimassist_block_highlight",
  "textures/ui/creator_icon", "textures/ui/time", "textures/ui/trade_icon", "textures/ui/random_dice", "textures/ui/icon_blackfriday",
  ...Object.values(LOGICAL_VANILLA), "textures/items/book_normal",
  "textures/items/coal", "textures/items/diamond", "textures/items/emerald", "textures/items/redstone_dust",
  "textures/items/experience_bottle", "textures/items/gold_ingot", "textures/items/iron_ingot",
  "textures/blocks/obsidian",
]);

const bundledVanillaArt = import.meta.glob<string>("../editor/resource-art/**/*.png", { eager: true, query: "?url", import: "default" });

export function vanillaTextureUrl(texture: string): string | undefined {
  if (VANILLA_WEB_TEXTURES.has(texture)) return publicUrl(`skin/vanilla/${texture.split("/").at(-1)}.png`);
  return texture.startsWith("textures/") ? bundledVanillaArt[`../editor/resource-art/${texture.slice("textures/".length)}.png`] : undefined;
}

export function editorIconUrl(icon: string): string | null {
  const [bottle, potion] = icon.split("@");
  if (potion) return vanillaTextureUrl(potionTexture(bottle, potion) ?? "") ?? null;
  const asset = resolveForeground(icon, false);
  return vanillaTextureUrl(asset.texture) ??
    (asset.local && (icon === "minecraft:torch" || asset.texture.startsWith("textures/tzgq/icons/")) ? publicUrl(asset.local) : null);
}

/** Built-in item art, unless the player imported a replacement image. */
export function shownIcon(icon: string, imported?: string | null): string | null {
  if (imported) return imported;
  return editorIconUrl(icon);
}

/**
 * Icon ids the picker can offer without pointing at a missing file. The prototype's short ids
 * (book, wood, sword, fire, portal) still render for old projects but are not offered: each
 * duplicates a vanilla item.
 */
export function editorIconChoices(): string[] {
  return Object.keys(VANILLA_ICONS).sort();
}
