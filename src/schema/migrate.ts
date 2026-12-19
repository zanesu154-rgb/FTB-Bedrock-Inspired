import { registered, type SiteLocale } from "../i18n/registry";
import { uiText } from "../i18n/messages";
import { z } from "zod";
import { EDITOR_SCHEMA_VERSION } from "./limits";
import type { LangPack } from "./lang";
import { parseConfig, type BackgroundConfig, type BackgroundLayer, type QuestConfig } from "./quest";

export type StoredProject = {
  editorSchemaVersion: number;
  config: QuestConfig;
  lang: LangPack;
};

export const projectLanguage = z.custom<SiteLocale>(
  value => registered.some(row => row.id === value));
const legacy = z.object({
  en_US: z.record(z.string()).default({}),
  zh_CN: z.record(z.string()).default({}),
}).strict();

const languages = z.record(projectLanguage, z.record(z.string()));

export function migrateLang(raw: unknown, version: number): LangPack {
  const values: LangPack = (version === 1 ? legacy : languages).parse(raw ?? {});
  values.en_US ??= {};
  values.zh_CN ??= {};
  return values;
}

// Autosave can capture unfinished commands and empty bundle item selectors, even in older undo snapshots.
// Revalidate the entire structure on a copy and restore the exact text before returning.
// Import and export must continue using the strict validators.
export function parseLocalDraft(raw: unknown, allowLegacyBlankItems = true): QuestConfig {
  try {
    return migrateBackgrounds(parseConfig(raw));
  } catch (error) {
    if (!(error instanceof z.ZodError) || !error.issues.length) throw error;
    const copy = structuredClone(raw);
    const restore = error.issues.map(({ path, code }) => {
      const field = path.at(-1);
      if (code !== "custom" || (field !== "command" && field !== "itemId")) throw error;
      const owner = (root: unknown) => path.slice(0, -1).reduce<unknown>((node, key) =>
        (node as Record<string, unknown>)[key], root) as Record<string, string>;
      const target = owner(copy);
      const original = owner(raw)[field];
      // Only bundle rows may be blank. Do not repair arbitrary invalid resource IDs.
      if (field === "itemId" && (!allowLegacyBlankItems || path.at(-3) !== "items" || original !== "")) throw error;
      target[field] = field === "command" ? "draft" : "minecraft:stone";
      return (parsed: QuestConfig) => { owner(parsed)[field] = original; };
    });
    const parsed = parseConfig(copy);
    for (const putBack of restore) putBack(parsed);
    return migrateBackgrounds(parsed);
  }
}

export function migrateProject(raw: unknown): StoredProject {
  return readProject(raw, parseConfig);
}

function readProject(raw: unknown, parse: typeof parseConfig): StoredProject {
  if (!raw || typeof raw !== "object") throw new Error(uiText("error.migrate.105"));
  const record = raw as { editorSchemaVersion?: unknown; config?: unknown; lang?: unknown };
  if (record.editorSchemaVersion !== 1 && record.editorSchemaVersion !== 2 && record.editorSchemaVersion !== 3 && record.editorSchemaVersion !== EDITOR_SCHEMA_VERSION) {
    throw new Error(uiText("error.migrate.106", { p0: String(record.editorSchemaVersion) }));
  }
  return {
    editorSchemaVersion: EDITOR_SCHEMA_VERSION,
    config: migrateBackgrounds(parse(record.config)),
    lang: migrateLang(record.lang, record.editorSchemaVersion),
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

export function legacyLayers(bg: BackgroundConfig | null | undefined): BackgroundLayer[] | undefined {
  if (bg === undefined) return undefined;
  return bg ? [{
    ...bg, id: "legacy", visible: true, aboveGraph: false,
    opacity: bg.opacity ?? 0.6, fit: bg.fit ?? "cover", scroll: bg.scroll ?? "fixed",
  }] : [];
}

// parseConfig returns a fresh tree. Do not materialize inherited layers on children.
function migrateBackgrounds(config: QuestConfig) {
  function upgrade(owner: { background?: BackgroundConfig | null; backgroundLayers?: BackgroundLayer[] }) {
    if (owner.background === undefined) return;
    owner.backgroundLayers ??= legacyLayers(owner.background);
    delete owner.background;
  }
  upgrade(config);
  for (const campaign of config.campaigns) for (const chapter of campaign.chapters) {
    upgrade(chapter);
    chapter.pages.forEach(upgrade);
  }
  return config;
}
