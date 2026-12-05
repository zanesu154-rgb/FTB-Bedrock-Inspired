import type { QuestConfig } from "../schema/quest";
import { isPng } from "../skin/uploads";

export function usedVanillaIcons(config: QuestConfig) {
  const ids = new Set<string>();
  const add = (id: string) => { if (/^minecraft:[a-z0-9_]+$/.test(id)) ids.add(id); };
  for (const campaign of config.campaigns) {
    for (const chapter of campaign.chapters) add(chapter.icon);
    for (const quest of campaign.quests) {
      add(quest.icon);
      for (const reward of quest.rewards) if (reward.type === "item") add(reward.itemId);
    }
  }
  return ids;
}

export function releaseIconTexture(id: string) {
  return `textures/tzgq/icons/${id.slice("minecraft:".length)}`;
}

export function isReleasePng(bytes: Uint8Array) {
  if (bytes.length < 24 || !isPng(bytes)) return false;
  const png = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return png.getUint32(12) === 0x49484452 && png.getUint32(16) === 64 && png.getUint32(20) === 64;
}
