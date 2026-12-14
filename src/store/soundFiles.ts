import { inspectSound } from "../audio/vorbis";
import { uiText } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import type { QuestConfig } from "../schema/quest";
import { challengeId, challengeSize, soundBudget, soundReferences } from "../schema/sounds";
import type { BlobRow } from "./db";

type StoredFile = Pick<BlobRow, "logicalId" | "blob">;

// A removed asset may still be in the undo stack. Its bytes stay in the source
// project, but copies and backups carry only the current library.
export function currentSound(config: QuestConfig, logicalId: string) {
  return !logicalId.startsWith("sound:") || Object.hasOwn(config.soundAssets ?? {}, logicalId.slice(6));
}

export function checkSoundBudget(config: QuestConfig, sizes: Map<string, number>, name: string, locale?: SiteLocale) {
  const builtin = !sizes.has(challengeId) && soundReferences(config, true).some(({ ref }) => ref.source === "builtin");
  const excess = [...sizes.values()].reduce((total, size) => total + size, builtin ? challengeSize : 0) - soundBudget;
  if (excess > 0) throw Error(uiText("sound.total", { name, bytes: excess }, locale));
}

export async function validateSoundFiles(config: QuestConfig, blobs: StoredFile[], locale?: SiteLocale) {
  const assets = config.soundAssets ?? {};
  const files = new Map(blobs.filter(b => b.logicalId.startsWith("sound:")).map(b => [b.logicalId.slice(6), b.blob]));
  const invalid = () => Error(uiText("sound.invalidAsset", {}, locale));
  if (files.size !== Object.keys(assets).length) throw invalid();
  for (const { ref } of soundReferences(config)) {
    if (ref.source === "imported" && (!ref.id || !files.has(ref.id))) throw invalid();
  }
  const sizes = new Map([...files].map(([id, blob]) => [id, blob.size]));
  const last = Object.values(assets).at(-1);
  if (last) checkSoundBudget(config, sizes, last.name, locale);
  for (const [id, { name, duration }] of Object.entries(assets)) {
    const blob = files.get(id);
    if (!blob) throw invalid();
    const inspected = await inspectSound(new Uint8Array(await blob.arrayBuffer()), name);
    if (inspected.id !== id || inspected.duration !== duration) throw invalid();
  }
}
