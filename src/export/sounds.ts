import legacyCompletion from "./legacyCompletion.txt?raw";
import challengeUrl from "../assets/challenge.ogg?url";
import { inspectSound } from "../audio/vorbis";
import { uiText } from "../i18n/messages";
import type { QuestConfig } from "../schema/quest";
import { challengeId, soundReferences } from "../schema/sounds";

const definitions = "Quests_RP/sounds/sound_definitions.json";
const folder = "sounds/tzgq/";
const path = (id: string) => "Quests_RP/" + folder + id + ".ogg";
const prefix = "tzgq.sound.";
type Files = Map<string, Uint8Array>;
type Definition = { category: string; sounds: { name: string }[] };
type Table = { format_version: string; sound_definitions: Record<string, Definition> };

function readTable(files: Files): Table {
  const bytes = files.get(definitions);
  return bytes ? JSON.parse(new TextDecoder().decode(bytes)) :
    { format_version: "1.14.0", sound_definitions: {} };
}

function used(config: QuestConfig) {
  const sounds = new Map<string, string[]>();
  for (const { ref, location } of soundReferences(config, true)) {
    if ((ref.source !== "builtin" && ref.source !== "imported") || !ref.id) continue;
    if (!sounds.has(ref.id)) sounds.set(ref.id, []);
    sounds.get(ref.id)!.push(location);
  }
  return sounds;
}

export async function writeSounds(files: Files, config: QuestConfig, imports?: ReadonlyMap<string, Uint8Array>) {
  const sounds = used(config);
  if (!sounds.size) return;
  const table = readTable(files);
  for (const [id, locations] of sounds) {
    const builtin = id === challengeId && !(imports?.has(id) && config.soundAssets?.[id]);
    const name = builtin ? "challenge.ogg" : config.soundAssets?.[id]?.name;
    const invalid = () => new Error(uiText("sound.invalid", { name: [name ?? id, ...locations].join(" · ") }));
    let bytes = imports?.get(id);
    if (builtin) {
      const response = await fetch(challengeUrl);
      if (!response.ok) throw invalid();
      bytes = new Uint8Array(await response.arrayBuffer());
    }
    if (!name || !bytes) throw invalid();
    let info;
    try { info = await inspectSound(bytes, name); }
    catch (error) { throw new Error([String(error), ...locations].join(" · ")); }
    if (info.id !== id) throw invalid();
    const event = prefix + id;
    const expected = { category: "ui", sounds: [{ name: folder + id }] };
    const old = table.sound_definitions[event];
    if (old && JSON.stringify(old) !== JSON.stringify(expected)) throw invalid();
    const previous = files.get(path(id));
    if (previous && (previous.length !== bytes.length || previous.some((v, i) => bytes![i] !== v))) throw invalid();
    files.set(path(id), bytes);
    table.sound_definitions[event] = expected;
  }
  files.set(definitions, new TextEncoder().encode(JSON.stringify(table, null, 2) + "\n"));
}

export function checkSounds(files: Files, config: QuestConfig): string[] {
  const sounds = used(config);
  const errors = new Set<string>();
  const entries = readTable(files).sound_definitions;
  for (const id of sounds.keys()) {
    const entry = entries[prefix + id];
    if (entry?.category !== "ui" || entry.sounds?.length !== 1 || entry.sounds[0]?.name !== folder + id ||
        !files.get(path(id))?.length) errors.add(prefix + id);
  }
  const expected = new Set([...sounds.keys()].map(path));
  for (const key of files.keys()) {
    if (key.toLowerCase().startsWith("quests_rp/" + folder) && !expected.has(key)) errors.add(key);
  }
  for (const event of Object.keys(entries)) {
    if (event.toLowerCase().startsWith(prefix) && !(event.startsWith(prefix) && sounds.has(event.slice(prefix.length)))) errors.add(event);
  }
  return [...errors].map(name => uiText("sound.invalid", { name }));
}

// Preserve the pre-override runtime bytes for projects without a sound policy.
// Keep the compatibility fragment limited to the dispatch block, so future
// fixes elsewhere in conditions/index.js also reach legacy projects.
export function preserveLegacyCompletion(files: Files, config: QuestConfig) {
  if (soundReferences(config).length) return;
  const path = "Quests_BP/scripts/conditions/index.js";
  const bytes = files.get(path);
  if (!bytes) return;
  const source = new TextDecoder().decode(bytes);
  const legacy = source.replace(/^  \/\/ BEGIN sound policy\n[\s\S]*?^  \/\/ END sound policy\n/m, () => legacyCompletion);
  if (legacy !== source) files.set(path, new TextEncoder().encode(legacy));
}
