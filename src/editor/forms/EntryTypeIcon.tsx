import { useState } from "react";
import { publicUrl } from "../../publicUrl";
import { BTB_CHECK } from "../../skin/btb";
import { shownIcon, vanillaTextureUrl } from "../../skin/itemArt";
import { releaseIcon, useReleaseArt, type ReleaseArt } from "../releaseArt";

const fallbackSymbols = {
  "minecraft:oak_planks": "▣",
  "minecraft:iron_sword": "⚔",
  "minecraft:bone": "🦴",
  "minecraft:wheat": "🌾",
  "minecraft:coal": "⛏",
  "minecraft:emerald": "♦",
  "minecraft:ender_pearl": "◉",
  "minecraft:netherrack": "◈",
  "minecraft:grass_block": "♧",
  "minecraft:elytra": "▲",
  "minecraft:redstone": "⚡",
  "minecraft:compass": "⌖",
  "minecraft:command_block": "⌘",
  "minecraft:name_tag": "⚑",
  "minecraft:oak_sign": "▤",
  "minecraft:chest": "▧",
  "textures/ui/random_dice": "⚄",
  "textures/ui/icon_blackfriday": "🎁",
  [BTB_CHECK]: "✓",
  "minecraft:experience_bottle": "✦",
  "minecraft:enchanted_book": "✧",
  "minecraft:brick_block": "▥",
  "minecraft:blast_furnace": "▦",
} as const;

const localBlockArt: Partial<Record<keyof typeof fallbackSymbols, string>> = {
  "minecraft:oak_planks": "oak_planks",
  "minecraft:netherrack": "netherrack",
  "minecraft:grass_block": "grass_block",
};

export type EntryTypeIconSource = keyof typeof fallbackSymbols;

export function entryTypeIconUrl(source: EntryTypeIconSource, art?: ReleaseArt) {
  if (source === BTB_CHECK || source.startsWith("textures/ui/")) return vanillaTextureUrl(source);
  const block = localBlockArt[source];
  return releaseIcon(art, source) ?? (block ? publicUrl(`skin/entry-types/${block}.png`) : shownIcon(source));
}

export function EntryTypeIcon({ source }: { source: EntryTypeIconSource }) {
  const icon = entryTypeIconUrl(source, useReleaseArt());
  const [failed, setFailed] = useState<string>();
  return <span className="resource-art entry-type-icon editor-icon" aria-hidden="true">
    {icon && icon !== failed ? <img src={icon} alt="" onError={() => setFailed(icon)} /> : fallbackSymbols[source]}
  </span>;
}
