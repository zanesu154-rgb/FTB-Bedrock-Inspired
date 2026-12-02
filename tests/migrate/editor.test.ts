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

  it("keeps the previous project when the payload is corrupt", () => {
    const previous = migrateProject(stored);
    const result = loadOrKeep({ editorSchemaVersion: 99, config: {} }, previous);
    expect(result.project).toBe(previous);
    expect(result.corrupt).toContain("99");
  });
});

describe("import guide", () => {
  it("shows when nothing has been imported", () => {
    expect(shouldShowImportGuide({ dismissed: false, blobCount: 0, publicAssets: false })).toBe(true);
    expect(shouldShowImportGuide({ dismissed: true, blobCount: 0, publicAssets: false })).toBe(false);
    expect(shouldShowImportGuide({ dismissed: false, blobCount: 2, publicAssets: false })).toBe(false);
  });
});
