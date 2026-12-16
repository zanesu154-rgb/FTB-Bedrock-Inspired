import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { parseConfig } from "../../src/schema/quest";
import { parseLocalDraft } from "../../src/schema/migrate";
import { decodeBackup } from "../../src/store/backup";
import { useEditor } from "../../src/store/editorStore";
import { loadSampleConfig } from "../helpers";

it("migrates the legacy dependency checkbox on read without changing the input or adding absent defaults", () => {
  const original = loadSampleConfig();
  expect(parseLocalDraft(original)).toEqual(original);
  for (const includeMainPackDependencies of [false, true]) {
    const legacy = { ...original, includeMainPackDependencies };
    const expected = { ...original, addonDependencyMode: includeMainPackDependencies ? "required" : "optional" };
    expect(parseLocalDraft(legacy)).toEqual(expected);
    expect(parseConfig({ ...legacy, addonDependencyMode: "optional" }).addonDependencyMode).toBe("optional");
    expect(legacy).not.toHaveProperty("addonDependencyMode");
  }
  expect(() => parseConfig({ ...original, addonDependencyMode: "off" })).toThrow();
  expect(() => parseConfig({ ...original, missingChapterPolicy: "unknown" })).toThrow();
});

it("tracks add-on settings in project history and backups", async () => {
  const state = useEditor.getState;
  await state().createProject("Add-ons", "sample");
  const original = state().config;
  state().setAddonDependencyMode("optional");
  state().setMissingChapterPolicy("satisfied");
  expect(state().config).toBe(original);
  state().setAddonDependencyMode("required");
  state().setMissingChapterPolicy("blocked");
  const backup = await decodeBackup(await state().backupProject());
  expect(backup.config).toMatchObject({ addonDependencyMode: "required", missingChapterPolicy: "blocked" });
  state().undo();
  expect(state().config).toEqual({ ...original, addonDependencyMode: "required" });
  state().undo();
  expect(state().config).toEqual(original);
  state().redo();
  state().redo();
  expect(state().config).toEqual(backup.config);
});
