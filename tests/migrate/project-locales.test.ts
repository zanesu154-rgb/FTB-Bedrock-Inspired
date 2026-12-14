import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import project from "../fixtures/v2-migration/project-v1.json";
import backup from "../fixtures/v2-migration/backup-v1.json";
import { migrateProject } from "../../src/schema/migrate";
import { projectKeys, resolveProjectText } from "../../src/schema/projectText";
import { db, type ProjectRow, type SessionRow } from "../../src/store/db";
import { useEditor } from "../../src/store/editorStore";

const state = useEditor.getState;
it("reads old drafts, empty strings and undo history without upgrading either IndexedDB row on open", async () => {
  const id = crypto.randomUUID();
  const old = { ...project, id, skinId: "prototype", lang: { zh_CN: { empty: "" } } } as unknown as ProjectRow;
  const config = migrateProject(project).config;
  config.campaigns[0].quests[0].rewards = [{ id: "draft", type: "command", command: "", textKey: "tzgq.cmd" }];
  const session = { ...backup.view, projectId: id, locale: "zh_CN", historyIndex: 1,
    history: [{ config: old.config, lang: old.lang }, { config, lang: old.lang }] } as SessionRow;
  await db.projects.add(old);
  await db.sessions.add(session);
  await state().selectProject(id);
  expect(state().corrupt).toBeNull();
  expect(state().lang).toEqual({ en_US: {}, zh_CN: { empty: "" } });
  expect(state().history[0].config.schemaVersion).toBe(2);
  expect(state().config.campaigns[0].quests[0].rewards[0]).toMatchObject({ command: "" });
  expect(state().locale).toBe("zh_CN");
  expect(state().skinId).toBe("adrift");
  state().setLocale("ja_JP");
  await state().backupProject();
  expect(await db.projects.get(id)).toEqual(old);
  expect(await db.sessions.get(id)).toEqual(session);
  state().setLang("ja_JP", "empty", "test");
  await vi.waitFor(async () => expect((await db.projects.get(id))?.editorSchemaVersion).toBe(4));
  await state().selectProject(id);
  expect(state().lang.ja_JP.empty).toBe("test");
  state().undo();
  expect(state().lang).not.toHaveProperty("ja_JP");
});

it("imports both kinds of v1 backup, preserves sparse v2 languages and refuses future versions", async () => {
  const legacy = { editorSchemaVersion: 1, config: backup.config, lang: backup.lang };
  expect(migrateProject(migrateProject(legacy))).toEqual(migrateProject(legacy));
  for (const raw of [legacy, backup]) {
    await state().restoreProject(JSON.stringify(raw));
    expect(state().lang).toEqual(backup.lang);
    expect((await db.projects.get(state().projectId!))?.editorSchemaVersion).toBe(4);
  }
  const key = state().config.campaigns[0].titleKey;
  state().setLocale("vi_VN");
  const before = state().lang;
  expect(resolveProjectText(before, "vi_VN", key).source).toBe("en_US");
  expect(before).not.toHaveProperty("vi_VN");
  state().setLang("vi_VN", key, "Chiến dịch");
  const v2 = JSON.parse(await state().backupProject());
  expect(v2).toMatchObject({ backupVersion: 4, editorSchemaVersion: 4, view: { locale: "vi_VN" } });
  await state().restoreProject(JSON.stringify(v2));
  expect(state().lang.vi_VN).toEqual({ [key]: "Chiến dịch" });
  expect(state().locale).toBe("vi_VN");
  const count = await db.projects.count();
  for (const patch of [{ backupVersion: 1 }, { backupVersion: 5 }, { editorSchemaVersion: 5 }, { lang: { zz_ZZ: {} } }]) {
    await expect(state().restoreProject(JSON.stringify({ ...v2, ...patch }))).rejects.toThrow();
  }
  expect(await db.projects.count()).toBe(count);
});

it("commits multiple translation buckets atomically, rejects stale previews and rolls back failed writes", async () => {
  await state().createProject("CSV", "blank");
  const current = state();
  const key = current.config.campaigns[0].titleKey;
  expect(projectKeys(current.config, { ...current.lang, ja_JP: { orphan: "", "tzgq.ui.book": "" } }))
    .toEqual([current.config.campaigns[0].chapters[0].titleKey, key].sort());
  const lang = { ...current.lang, fr_FR: { [key]: "Livre" }, ko_KR: { [key]: "책" } };
  await current.applyTranslations(current, current.lang);
  expect(state().history).toBe(current.history);
  await db.sessions.get(current.projectId!); // Drain the new project’s initial view save.
  const fail = vi.spyOn(db.sessions, "put").mockRejectedValueOnce(new Error("quota"));
  try {
    await expect(current.applyTranslations(current, lang)).rejects.toThrow("quota");
  } finally { fail.mockRestore(); }
  expect((await db.projects.get(current.projectId!))?.lang).toEqual(current.lang);
  expect(state().history).toBe(current.history);
  await current.applyTranslations(current, lang);
  expect(state().historyIndex).toBe(current.historyIndex + 1);
  await expect(current.applyTranslations(current, lang)).rejects.toThrow();
  state().undo();
  expect(state().lang).toEqual(current.lang);
  state().redo();
  expect(state().lang).toEqual(lang);
});
