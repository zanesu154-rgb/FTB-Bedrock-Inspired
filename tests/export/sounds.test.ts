import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { checkSounds, writeSounds } from "../../src/export/sounds";
import { challengeId, soundLimit, soundRef, type SoundRef } from "../../src/schema/sounds";
import { soundIssues } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const ogg = new Uint8Array(readFileSync("src/assets/challenge.ogg"));
const builtin: SoundRef = { source: "builtin", id: challengeId };
const imported: SoundRef = { source: "imported", id: challengeId };
const path = "Quests_RP/sounds/tzgq/" + challengeId + ".ogg";
const definitions = "Quests_RP/sounds/sound_definitions.json";
const event = "tzgq.sound." + challengeId;
const decode = (files: Map<string, Uint8Array>, key: string) => new TextDecoder().decode(files.get(key));
const input = () => ({ ...context(), config: loadSampleConfig(), template: loadTemplate(), identity: newIdentity(), loadFrame: loadPublicFrame });
afterEach(() => vi.unstubAllGlobals());

it("ships the author's original only on demand, preserving volume and pitch in the script", async () => {
  const options = input();
  const fetch = vi.fn(async () => new Response(ogg));
  vi.stubGlobal("fetch", fetch);
  options.config.sounds = { chapterComplete: builtin, questComplete: { source: "vanilla", id: "random.toast" } };
  options.config.campaigns[0].quests[0].completionSound = { ...builtin, volume: 0.3, pitch: 1.4 };
  const { files } = await buildPackFiles(options);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(files.get(path)).toEqual(ogg);
  const script = decode(files, "Quests_BP/scripts/config/quests_config.js");
  expect(script).toContain('"pitch": 1.4');
  expect(script).toContain('"volume": 0.3');
  expect(script).toContain("random.toast");
  expect(JSON.parse(decode(files, definitions)).sound_definitions).toEqual({
    [event]: { category: "ui", sounds: [{ name: "sounds/tzgq/" + challengeId }] },
  });
  expect(soundIssues(options.config, {})).toMatchObject([{ code: "sound.long", severity: "warning" }]);
});

it("deduplicates imports and built-ins, merges definitions, and detects collisions and orphan files", async () => {
  const options = input();
  options.config.sounds = { questComplete: imported, chapterComplete: builtin };
  options.config.soundAssets = { [challengeId]: { name: "custom.ogg", duration: 6.809 } };
  const soundFiles = new Map([[challengeId, ogg]]);
  const entry = { category: "ui", sounds: [{ name: "sounds/other" }] };
  const table = (key: string) => new TextEncoder().encode(JSON.stringify({ format_version: "1.14.0", sound_definitions: { [key]: entry } }));
  options.template.set(definitions, table("other"));
  const { files } = await buildPackFiles({ ...options, soundFiles });
  expect([...files.keys()].filter(name => name.endsWith(".ogg"))).toEqual([path]);
  expect(JSON.parse(decode(files, definitions)).sound_definitions.other).toEqual(entry);
  expect(decode(files, "Quests_BP/scripts/config/quests_config.js")).not.toContain("custom.ogg");
  files.delete(path);
  files.set(path.toUpperCase(), ogg);
  expect(checkSounds(files, options.config)).toHaveLength(2);
  files.set(definitions, table(event));
  await expect(writeSounds(files, options.config, soundFiles)).rejects.toThrow();
  await expect(writeSounds(new Map(), options.config, new Map([[challengeId, ogg.slice(2)]]))).rejects.toThrow();
});

it("omits unused, muted and entirely overridden files", async () => {
  const options = input();
  options.config.sounds = { questComplete: builtin, chapterComplete: { ...builtin, volume: 0 } };
  for (const c of options.config.campaigns) for (const q of c.quests) q.completionSound = { source: "silent" };
  const { files } = await buildPackFiles(options);
  expect([...files.keys()].filter(name => name.startsWith("Quests_RP/sounds/"))).toEqual([]);
  expect(soundRef.safeParse({ source: "vanilla", id: "ui.toast.challenge_complete" }).success).toBe(false);
  expect(soundRef.safeParse({ source: "imported", id: "../escape" }).success).toBe(false);
});

it("checks the 5 MiB boundary after resolving references and identifies the file and quest", async () => {
  const options = input();
  const config = options.config;
  const soundFiles = new Map<string, Uint8Array>();
  config.soundAssets = {};
  const quests = config.campaigns.flatMap(c => c.quests);
  for (let i = 0; i < 11; i++) {
    const id = String(i).padStart(64, "0");
    soundFiles.set(id, new Uint8Array(i === 10 ? 120 * 1024 : soundLimit));
    config.soundAssets[id] = { name: i + ".ogg", duration: 1 };
    quests[i].completionSound = { source: "imported", id };
  }
  expect(soundIssues(config, { soundFiles })).toEqual([]);
  soundFiles.set(quests[10].completionSound!.id!, new Uint8Array(120 * 1024 + 1));
  await expect(buildPackFiles({ ...options, soundFiles })).rejects.toThrow("10.ogg · " + config.campaigns[0].id + "/" + quests[10].id);
});

it("resolves chapter overrides before packing, sharing challenge.ogg and dropping unused defaults", async () => {
  const options = input();
  const chapters = options.config.campaigns.flatMap(c => c.chapters);
  options.config.sounds = { chapterComplete: { source: "imported", id: "b".repeat(64) } };
  for (const chapter of chapters) chapter.completionSound = builtin;
  const fetch = vi.fn(async () => new Response(ogg));
  vi.stubGlobal("fetch", fetch);
  const { files } = await buildPackFiles(options);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect([...files.keys()].filter(k => k.endsWith(".ogg"))).toEqual([path]);
  const script = decode(files, "Quests_BP/scripts/config/quests_config.js");
  expect(script.match(/"completionSound":/g)).toHaveLength(chapters.length);
  expect(decode(files, "Quests_BP/scripts/conditions/index.js")).toContain("chapter?.completionSound");
  for (const chapter of chapters) chapter.completionSound = { source: "silent" };
  options.config.sounds.chapterComplete = builtin;
  const muted = await buildPackFiles(options);
  expect(muted.files.has(definitions)).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
});
