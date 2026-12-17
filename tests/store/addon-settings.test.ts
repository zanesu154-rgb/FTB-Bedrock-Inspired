import { canonQuest } from "../../src/export/configJs";
import { validate } from "../../src/schema/validate";
import { context } from "../helpers";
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

it("round-trips claim exclusions, flags auto-claim and undoes a batch in one step", async () => {
  const state = useEditor.getState;
  await state().createProject("Claim controls", "sample");
  const ids = ["ready", "supplies"];
  await state().updateQuest(ids[0], { autoClaim: true });
  state().select({ kind: "quests", ids });
  state().setClaimExclusion(true);
  const { config } = await decodeBackup(await state().backupProject());
  expect(canonQuest(config.campaigns[0].quests.find(q => q.id === "ready")!)).toMatchObject({ excludeFromClaimAll: true });
  expect(config.campaigns[0].quests.filter(q => q.excludeFromClaimAll).map(q => q.id)).toEqual(ids);
  expect(validate(config, context())).toContainEqual(expect.objectContaining({ severity: "info", code: "autoclaim.excluded" }));
  state().undo();
  expect(state().config.campaigns[0].quests.some(q => q.excludeFromClaimAll)).toBe(false);
});
