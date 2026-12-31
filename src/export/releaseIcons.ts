import { enchantIcon } from "../schema/enchant";
import { storedIcon } from "../schema/energy";
import entityArtVariants from "../editor/entityArtVariants.json";
import { releaseIdFor } from "../skin/vanilla-icons";
import { biomeItem, conditionIconItem, dimensionItem } from "../schema/conditionArt";
import type { LeafReward, QuestConfig } from "../schema/quest";
import { lotteryAnimated } from "./lottery";
import { isPng } from "../skin/uploads";
import { carouselMembers, type AnyOfKind } from "../schema/anyOf";
import { questSlotCarousels, shownCells } from "../schema/recipe";

export const entityReleaseKey = (id: string) => "entity:" + id;

export function nodeReleaseKey(icon: string) {
  const id = releaseIdFor(icon);
  return id && Object.hasOwn(entityArtVariants, id.slice("minecraft:".length)) ? entityReleaseKey(id) : id;
}

/** Only one icon is drawn per bundle, irrespective of its contents. */
export function bundleIcons(config: QuestConfig, reelsOnly = false) {
  const ids = new Set<string>();
  const add = (entry: LeafReward) => {
    if (entry.type !== "bundle") return;
    const id = entry.icon || entry.items[0]?.itemId;
    if (id) ids.add(id);
  };
  for (const campaign of config.campaigns) for (const quest of campaign.quests) for (const reward of quest.rewards) {
    if (!reelsOnly && reward.type === "choice") reward.options.forEach(add);
    if (reward.type === "random" && lotteryAnimated(reward)) reward.pool.forEach(entry => add(entry.reward));
  }
  return ids;
}

export function usedVanillaIcons(config: QuestConfig, uploadedIds?: ReadonlySet<string>) {
  const ids = new Set<string>();
  const add = (icon: string) => { const id = releaseIdFor(icon); if (id) ids.add(id); };
  const addNode = (icon: string) => {
    const id = nodeReleaseKey(icon);
    if (id && !uploadedIds?.has(icon)) ids.add(id);
  };
  bundleIcons(config).forEach(addNode);
  for (const { reroll } of config.bounties ?? []) if (reroll?.cost.type === "item") add(reroll.cost.itemId);
  for (const campaign of config.campaigns) {
    for (const chapter of campaign.chapters) addNode(chapter.icon);
    for (const quest of campaign.quests) {
      addNode(quest.icon);
      for (const condition of quest.conditions) {
        if (condition.type === "collect" || condition.type === "use_item") add(condition.itemId);
        if (condition.type === "break_block" || condition.type === "place_block" || condition.type === "nearby_block") add(condition.blockId);
        if (((condition.type === "kill" || condition.type === "tame" || condition.type === "breed") || condition.type === "interact_entity") && condition.entityId && /^minecraft:[a-z0-9_]+$/.test(condition.entityId)) {
          ids.add(entityReleaseKey(condition.entityId));
          add(condition.entityId + "_spawn_egg");
        }
        if (condition.type === "kill" && condition.family) add("minecraft:iron_sword");
        if (condition.type === "reach_dimension" || condition.type === "reach_area") {
          add(dimensionItem(condition.dimensionId));
        }
        if (condition.type === "reach_biome") add(biomeItem(condition.biomeId));
        if (condition.type === "enter_structure") add("minecraft:compass");
        if (condition.type === "reach_height") add("minecraft:elytra");
        if (condition.type === "has_tag") add("minecraft:name_tag");
        if (condition.type === "scoreboard") add("minecraft:oak_sign");
        if (condition.type === "enchanted_item") add(enchantIcon(condition));
        if (condition.type === "active_multiblock" || condition.type === "build_structure") add(conditionIconItem(condition)!);
        if (condition.type === "nearby_energy") add(condition.blockId ?? storedIcon(condition));
        if (condition.type === "script_event") add("minecraft:command_block");
      }
      for (const cell of shownCells(quest)) if (!cell.items[0].potion) add(cell.items[0].itemId);
      const addLeafRewardIcons = (reward: { type: string; itemId?: string; icon?: string }) => {
        if (reward.type === "item" && reward.itemId) add(reward.itemId);
        else if (reward.type === "command") reward.icon ? addNode(reward.icon) : add("minecraft:command_block");
        else if (reward.type === "scoreboard") reward.icon ? addNode(reward.icon) : add("minecraft:oak_sign");
        else if (reward.type === "loot_table") reward.icon ? addNode(reward.icon) : add("minecraft:chest");
      };
      for (const reward of quest.rewards) {
        if (reward.type === "random") {
          if (reward.icon) addNode(reward.icon);
          if (lotteryAnimated(reward)) for (const { reward: entry } of reward.pool) {
            if (entry.type === "item") add(entry.itemId);
          }
        } else if (reward.type === "choice") {
          if (reward.icon) addNode(reward.icon);
          for (const option of reward.options) addLeafRewardIcons(option);
        } else {
          addLeafRewardIcons(reward);
        }
      }
    }
  }
  return ids;
}

/** Release ids that can provide one carousel frame for an any-of member, best first. */
export function memberReleaseIds(kind: AnyOfKind, id: string): string[] {
  if (kind === "entity") {
    if (!/^minecraft:[a-z0-9_]+$/.test(id)) return [];
    return [entityReleaseKey(id), id + "_spawn_egg"];
  }
  if (id.includes("@")) return [id];
  const release = releaseIdFor(id);
  return release ? [release] : [];
}

/** Release ids needed only for any-of carousels (loaded for the strips, not exported one by one). */
export function carouselReleaseIds(config: QuestConfig) {
  const ids = new Set<string>();
  for (const campaign of config.campaigns) {
    for (const quest of campaign.quests) {
      if (quest.iconIds?.length) for (const icon of [quest.icon, ...quest.iconIds]) {
        const release = nodeReleaseKey(icon);
        if (release) ids.add(release);
      }
      for (const members of [...quest.conditions.map(carouselMembers), ...questSlotCarousels(quest)]) {
        if (!members) continue;
        for (const id of members.ids) if (id) for (const release of memberReleaseIds(members.kind, id)) ids.add(release);
      }
    }
  }
  return ids;
}

export function releaseIconTexture(id: string) {
  return `textures/tzgq/icons/${id.startsWith("entity:") ? "entity_" : ""}${id.slice(id.lastIndexOf(":") + 1)}`;
}

export function isReleasePng(bytes: Uint8Array) {
  if (bytes.length < 24 || !isPng(bytes)) return false;
  const png = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return png.getUint32(12) === 0x49484452 && png.getUint32(16) === 64 && png.getUint32(20) === 64;
}
