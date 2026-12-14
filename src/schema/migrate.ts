import { uiText } from "../i18n/messages";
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

// Autosave can capture unfinished command strings, even in older undo snapshots.
// Revalidate the entire structure on a copy and restore the exact text before returning.
// Import and export must continue using the strict validators.
export function parseLocalDraft(raw: unknown): QuestConfig {
  try {
    return parseConfig(raw);
  } catch (error) {
    if (!(error instanceof z.ZodError) || !error.issues.length ||
        !error.issues.every(issue => issue.code === "custom" && issue.path.at(-1) === "command")) throw error;
    const copy = structuredClone(raw);
    const restore = error.issues.map(({ path }) => {
      const owner = (root: unknown) => path.slice(0, -1).reduce<unknown>((node, key) =>
        (node as Record<string, unknown>)[key], root) as { command: string };
      const target = owner(copy);
      const original = target.command;
      target.command = "draft";
      return (parsed: QuestConfig) => { owner(parsed).command = original; };
    });
    const parsed = parseConfig(copy);
    for (const putBack of restore) putBack(parsed);
    return parsed;
  }
}

export function migrateProject(raw: unknown): StoredProject {
  return readProject(raw, parseConfig);
}

function readProject(raw: unknown, parse: typeof parseConfig): StoredProject {
  if (!raw || typeof raw !== "object") throw new Error(uiText("error.migrate.105"));
  const record = raw as { editorSchemaVersion?: unknown; config?: unknown; lang?: unknown };
  if (record.editorSchemaVersion !== EDITOR_SCHEMA_VERSION) {
    throw new Error(uiText("error.migrate.106", { p0: String(record.editorSchemaVersion) }));
  }
  return {
    editorSchemaVersion: EDITOR_SCHEMA_VERSION,
    config: parse(record.config),
    lang: languages.parse(record.lang ?? {}),
  };
}

/** Corrupt payloads are returned to the caller and never written back over previous. */
export function loadOrKeep(raw: unknown, previous: StoredProject | null): { project: StoredProject | null; corrupt?: string; error?: string } {
  try {
    return { project: readProject(raw, parseLocalDraft) };
  } catch (error) {
    return { project: previous, corrupt: JSON.stringify(raw), error: error instanceof Error ? error.message : String(error) };
  }
}
