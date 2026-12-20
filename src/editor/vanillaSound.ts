import index from "../schema/vanillaSoundIndex.generated.json";
import { fsb5ToWav } from "./fsb5";

export const vanillaSoundRevision = index.revision;

export type VanillaSoundEntry = { path: string; ext: ".fsb" | ".ogg"; volume: number; pitch: number } | { missing: true };

export function vanillaSoundEntry(event: string): VanillaSoundEntry | undefined {
  return (index.events as Record<string, VanillaSoundEntry>)[event];
}

const cache = new Map<string, AudioBuffer>();

function urls(path: string, ext: string) {
  const file = `${path}${ext}`;
  return [
    `https://cdn.jsdelivr.net/gh/Mojang/bedrock-samples@${vanillaSoundRevision}/resource_pack/${file}`,
    `https://raw.githubusercontent.com/Mojang/bedrock-samples/${vanillaSoundRevision}/resource_pack/${file}`,
  ];
}

async function download(path: string, ext: string) {
  const [cdn, raw] = urls(path, ext);
  for (const [url, timeout] of [[cdn, 4000], [raw, 15000]] as const) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
      if (response.ok) return await response.arrayBuffer();
    } catch {
      // Try the next official source.
    }
  }
  throw Error("offline");
}

export async function loadVanillaSound(event: string, context: AudioContext) {
  const cached = cache.get(event);
  if (cached) return cached;
  const entry = vanillaSoundEntry(event);
  if (!entry || "missing" in entry) throw Error("game-only");
  const bytes = await download(entry.path, entry.ext);
  let wav = bytes;
  if (entry.ext === ".fsb") {
    try {
      wav = fsb5ToWav(bytes);
    } catch (cause) {
      if ((cause as Error).message === "unsupported codec") throw Error("game-only");
      throw cause;
    }
  }
  const buffer = await context.decodeAudioData(wav.slice(0));
  cache.set(event, buffer);
  return buffer;
}

export function clearVanillaSoundCache() {
  cache.clear();
}
