import { errorCodes } from "../helpers";
import { describe, expect, it } from "vitest";
import { EDITOR_SCHEMA_VERSION } from "../../src/schema/limits";
import { loadOrKeep, migrateProject } from "../../src/schema/migrate";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { shouldShowImportGuide } from "../../src/store/guide";

describe("editor migration", () => {
  const stored = { editorSchemaVersion: EDITOR_SCHEMA_VERSION, config: loadSampleConfig(), lang: sampleLang };

  it("loads version 1", () => {
    expect(migrateProject(stored).config.campaigns[0].id).toBe("trail");
  });

  it.each(["", " / ", "a".repeat(513), "say\thello"])("recovers unfinished command strings only in local drafts (%#)", command => {
    const raw = structuredClone(stored);
    const reward = { id: "cmd", type: "command" as const, command, textKey: "tzgq.cmd" };
    raw.config.campaigns[0].quests[0].rewards = [reward];
    expect(() => migrateProject(raw)).toThrow();
    const restored = loadOrKeep(raw, null).project!;
    expect(restored.config.campaigns[0].quests[0].rewards[0]).toEqual(reward);
    expect(reward.command).toBe(command);
    expect(errorCodes(restored.config)).toContain("reward.command");
    reward.id = "";
    expect(loadOrKeep(raw, null).corrupt).toBeDefined();
  });

  it("keeps the previous project when the payload is corrupt", () => {
    const previous = migrateProject(stored);
    const result = loadOrKeep({ editorSchemaVersion: 99, config: {} }, previous);
    expect(result.project).toBe(previous);
    expect(result.corrupt).toContain("99");
  });
});

describe("import guide", () => {
  it("does not block the editor when nothing has been imported", () => {
    expect(shouldShowImportGuide({ dismissed: false, blobCount: 0, publicAssets: false })).toBe(false);
    expect(shouldShowImportGuide({ dismissed: false, blobCount: 2, publicAssets: true })).toBe(false);
  });
});
