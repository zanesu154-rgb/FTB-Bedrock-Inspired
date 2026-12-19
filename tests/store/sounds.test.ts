import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { challengeId, soundBudget, soundLimit } from "../../src/schema/sounds";
import { useEditor } from "../../src/store/editorStore";
import { checkSoundBudget } from "../../src/store/soundFiles";
import { db } from "../../src/store/db";

const state = useEditor.getState;
const bytes = new Uint8Array(readFileSync("src/assets/challenge.ogg"));
const file = (name = "test.ogg") => new File([bytes], name, { type: "audio/ogg" });

it("deduplicates sounds, guards references and preserves the undo library only in its source project", async () => {
  await state().createProject();
  const source = state().projectId!;
  expect(state().config.sounds?.questComplete).toEqual({ source: "vanilla", id: "random.orb" });
  const id = await state().importSound(file());
  expect(id).toBe(challengeId);
  expect(await state().importSound(file("alias.ogg"))).toBe(id);
  expect(state().config.soundAssets).toEqual({ [id]: { name: "test.ogg", duration: expect.any(Number) } });
  state().setSound("rewardClaimed", { source: "imported", id, volume: 0 });
  expect(() => state().removeSound(id)).toThrow();
  state().setSound("rewardClaimed", { source: "silent" });
  state().updateQuest("ready", { completionSound: { source: "imported", id } });
  expect(() => state().removeSound(id)).toThrow();
  const text = await state().backupProject();
  state().undo();
  state().removeSound(id);
  expect(JSON.parse(await state().backupProject()).blobs).toHaveLength(0);
  state().undo();
  expect(state().config.soundAssets?.[id].name).toBe("test.ogg");
  state().redo();
  await state().duplicate();
  await state().selectProject(state().projects.at(-1)!.id);
  expect(state().soundFiles).toEqual({});
  await state().restoreProject(text);
  expect(state().projectId).not.toBe(source);
  expect(state().soundFiles[id].length).toBe(bytes.length);
  expect(JSON.parse(await state().backupProject())).toEqual(JSON.parse(text));
  await state().duplicate();
  await state().selectProject(state().projects.at(-1)!.id);
  expect(state().soundFiles[id].length).toBe(bytes.length);
  await state().selectProject(source);
  expect(state().config.soundAssets?.[id]).toBeUndefined();
});

it("rejects invalid imports and damaged backups before writing, preserving legacy defaults", async () => {
  await state().createProject();
  await expect(state().importSound(new File([new Uint8Array(soundLimit + 1)], "big.ogg"))).rejects.toThrow();
  await expect(state().importSound(new File(["invalid"], "bad.ogg"))).rejects.toThrow();
  expect(state().soundFiles).toEqual({});
  const legacy = JSON.parse(await state().backupProject());
  delete legacy.config.sounds;
  await state().restoreProject(JSON.stringify(legacy));
  expect(state().config.sounds).toBeUndefined();
  const id = await state().importSound(file());
  const original = state().projectId;
  const count = await db.projects.count();
  const backup = JSON.parse(await state().backupProject());
  const reject = async () => expect(state().restoreProject(JSON.stringify(backup))).rejects.toThrow();
  backup.config.soundAssets[id].duration++;
  await reject();
  backup.config.soundAssets[id].duration = state().config.soundAssets![id].duration;
  backup.blobs[0].base64 = "YWJj";
  await reject();
  backup.blobs = [];
  await reject();
  delete backup.config.soundAssets[id];
  backup.config.sounds = { questComplete: { source: "imported", id } };
  await reject();
  expect(state().projectId).toBe(original);
  expect(await db.projects.count()).toBe(count);
});

it("discards a pending import after switching projects", async () => {
  await state().createProject();
  const input = file();
  let finish!: (value: ArrayBuffer) => void;
  input.arrayBuffer = () => new Promise(resolve => { finish = resolve; });
  const pending = state().importSound(input);
  await state().createProject();
  finish(bytes.buffer);
  await expect(pending).rejects.toThrow();
  expect(state().soundFiles).toEqual({});
  expect(state().config.soundAssets).toBeUndefined();
});

it("counts built-in audio once at the total byte limit", async () => {
  await state().createProject();
  state().setSound("questComplete", { source: "builtin", id: challengeId });
  const check = (extra: number) => checkSoundBudget(state().config, new Map([
    [challengeId, bytes.length], ["other", soundBudget - bytes.length + extra],
  ]), "extra.ogg");
  expect(() => check(0)).not.toThrow();
  expect(() => check(1)).toThrow();
});

it("restores chapter overrides through history and backups and protects their imports", async () => {
  await state().createProject();
  const chapter = () => state().config.campaigns[0].chapters[0];
  const id = await state().importSound(file());
  const ref = { source: "imported" as const, id, pitch: 1.25 };
  state().updateChapter(chapter().id, { completionSound: ref });
  expect(() => state().removeSound(id)).toThrow();
  state().undo();
  expect(chapter().completionSound).toBeUndefined();
  state().redo();
  expect(chapter().completionSound).toEqual(ref);
  const backup = await state().backupProject();
  state().updateChapter(chapter().id, { completionSound: undefined });
  state().removeSound(id);
  await state().restoreProject(backup);
  expect(chapter().completionSound).toEqual(ref);
  expect(state().soundFiles[id]).toEqual(bytes);
});
