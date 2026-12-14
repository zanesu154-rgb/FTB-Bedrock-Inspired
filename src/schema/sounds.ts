import { z } from "zod";
import type { QuestConfig } from "./quest";

// Verified against bedrock-samples 8f675ac, see docs/spec/page-media-and-sounds.md.
export const vanillaSounds = ["random.orb", "random.levelup", "random.toast", "note.pling", "random.totem", "beacon.activate"] as const;
export const challengeId = "f07e5adb108072ac589d864048d76a74bb8c4938e5d48d4b28a4a5d017978ffc";
export const challengeSize = 114842;
export const soundLimit = 500 * 1024;
export const soundBudget = 5 * 1024 ** 2;
const hash = z.string().regex(/^[0-9a-f]{64}$/);
export const soundRef = z.object({
  source: z.enum(["silent", "vanilla", "builtin", "imported"]),
  id: z.string().optional(),
  volume: z.number().finite().min(0).max(1).optional(),
  pitch: z.number().finite().min(0.5).max(2).optional(),
}).strict().refine(({ source, id }) => {
  switch (source) {
    case "silent": return id === undefined;
    case "vanilla": return z.enum(vanillaSounds).safeParse(id).success;
    case "builtin": return id === challengeId;
    case "imported": return hash.safeParse(id).success;
  }
});
export type SoundRef = z.infer<typeof soundRef>;
export const projectSounds = z.object({
  questComplete: soundRef.optional(),
  chapterComplete: soundRef.optional(),
  rewardClaimed: soundRef.optional(),
}).strict();
export const soundAssets = z.record(hash, z.object({
  name: z.string().min(1).regex(/\.ogg$/i),
  duration: z.number().finite().positive(),
}).strict());

// For editing, include even dormant defaults. For packaging, resolve inheritance
// at each quest before deduplicating so an entirely overridden default costs nothing.
export function soundReferences(config: QuestConfig, effective = false) {
  const refs: { ref: SoundRef; location: string }[] = [];
  const add = (ref: SoundRef | undefined, location: string) => {
    if (ref && (!effective || (ref.source !== "silent" && ref.volume !== 0))) refs.push({ ref, location });
  };
  if (!effective) for (const [key, ref] of Object.entries(config.sounds ?? {})) add(ref, key);
  for (const campaign of config.campaigns) {
    const required = new Set(campaign.quests.filter(q => !q.optional).map(q => q.chapterId));
    for (const chapter of campaign.chapters) {
      if (effective && !required.has(chapter.id)) continue;
      add(chapter.completionSound ?? (effective ? config.sounds?.chapterComplete : undefined),
        campaign.id + "/chapter/" + chapter.id);
    }
    for (const quest of campaign.quests) {
      const path = campaign.id + "/" + quest.id;
      add(quest.completionSound ?? (effective ? config.sounds?.questComplete : undefined), path);
      if (effective && quest.rewards.length) add(config.sounds?.rewardClaimed, path + " · rewardClaimed");
    }
  }
  return refs;
}
