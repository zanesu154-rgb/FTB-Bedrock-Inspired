import { z } from "zod";
import { EDITOR_SCHEMA_VERSION } from "./limits";
import type { LangPack } from "./lang";
import { parseConfig, type QuestConfig } from "./quest";

export type StoredProject = {
  editorSchemaVersion: number;
  config: QuestConfig;
  lang: LangPack;
};

const languages = z.object({
  en_US: z.record(z.string()).default({}),
  zh_CN: z.record(z.string()).default({}),
}).strict();

export function migrateProject(raw: unknown): StoredProject {
  if (!raw || typeof raw !== "object") throw new Error("项目数据损坏");
  const record = raw as { editorSchemaVersion?: unknown; config?: unknown; lang?: unknown };
  if (record.editorSchemaVersion !== EDITOR_SCHEMA_VERSION) {
    throw new Error(`无法迁移的编辑器版本：${String(record.editorSchemaVersion)}`);
  }
  return {
    editorSchemaVersion: EDITOR_SCHEMA_VERSION,
    config: parseConfig(record.config),
    lang: languages.parse(record.lang ?? {}),
  };
}

/** Corrupt payloads are returned to the caller and never written back over previous. */
export function loadOrKeep(raw: unknown, previous: StoredProject | null): { project: StoredProject | null; corrupt?: string; error?: string } {
  try {
    return { project: migrateProject(raw) };
  } catch (error) {
    return { project: previous, corrupt: JSON.stringify(raw), error: error instanceof Error ? error.message : String(error) };
  }
}
