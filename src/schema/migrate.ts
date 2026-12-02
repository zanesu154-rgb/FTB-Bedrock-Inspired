import { EDITOR_SCHEMA_VERSION } from "./limits";
import type { LangPack } from "./lang";
import { parseConfig, type QuestConfig } from "./quest";

export type StoredProject = {
  editorSchemaVersion: number;
  config: QuestConfig;
  lang: LangPack;
};

export function migrateProject(raw: unknown): StoredProject {
  if (!raw || typeof raw !== "object") throw new Error("项目数据损坏");
  const record = raw as { editorSchemaVersion?: unknown; config?: unknown; lang?: LangPack };
  if (record.editorSchemaVersion !== EDITOR_SCHEMA_VERSION) {
    throw new Error(`无法迁移的编辑器版本：${String(record.editorSchemaVersion)}`);
  }
  return {
    editorSchemaVersion: EDITOR_SCHEMA_VERSION,
    config: parseConfig(record.config),
    lang: {
      en_US: { ...(record.lang?.en_US ?? {}) },
      zh_CN: { ...(record.lang?.zh_CN ?? {}) },
    },
  };
}

/** Corrupt payloads are returned to the caller and never written back over previous. */
export function loadOrKeep(raw: unknown, previous: StoredProject | null): { project: StoredProject | null; corrupt?: string } {
  try {
    return { project: migrateProject(raw) };
  } catch {
    return { project: previous, corrupt: JSON.stringify(raw) };
  }
}
