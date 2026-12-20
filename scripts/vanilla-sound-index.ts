import { writeFile } from "node:fs/promises";
import { vanillaSounds } from "../src/schema/sounds";

// Same locked bedrock-samples revision as scripts/name-shards.ts.
export const revision = "8f675ac1018d3c170a8cc1027421275c7867ad2b";

const root = `https://cdn.jsdelivr.net/gh/Mojang/bedrock-samples@${revision}/resource_pack/`;

type SoundEntry = string | { name?: string; volume?: number; pitch?: number };
type Definition = { volume?: number; pitch?: number; sounds?: SoundEntry[] };

async function exists(path: string) {
  const response = await fetch(root + path, { method: "HEAD" });
  return response.ok;
}

async function locate(name: string) {
  for (const ext of [".fsb", ".ogg"] as const) {
    if (await exists(name + ext)) return ext;
  }
  return undefined;
}

const response = await fetch(root + "sounds/sound_definitions.json");
if (!response.ok) throw Error("sound_definitions.json " + response.status);
const definitions = (await response.json() as { sound_definitions: Record<string, Definition> }).sound_definitions;

const events: Record<string, { path: string; ext: ".fsb" | ".ogg"; volume: number; pitch: number } | { missing: true }> = {};
for (const event of vanillaSounds) {
  const definition = definitions[event];
  const first = definition?.sounds?.[0];
  const path = typeof first === "string" ? first : first?.name;
  const ext = path ? await locate(path) : undefined;
  if (!path || !ext) {
    events[event] = { missing: true };
    continue;
  }
  const own = typeof first === "object" ? first : undefined;
  events[event] = {
    path,
    ext,
    volume: own?.volume ?? definition?.volume ?? 1,
    pitch: own?.pitch ?? definition?.pitch ?? 1,
  };
}

await writeFile("src/schema/vanillaSoundIndex.generated.json", JSON.stringify({ revision, events }, null, 2) + "\n");
console.log(events);
