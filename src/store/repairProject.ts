import { ZodError } from "zod";
import { loadOrKeep, migrateLang, parseLocalDraft, projectLanguage } from "../schema/migrate";
import { MAX_POOL_WEIGHT } from "../schema/numeric";
import { db, type SessionRow } from "./db";

export type NumberChange = { path: string; before: string; after: number };

export function readHistory(session: SessionRow | undefined, version: number) {
  if (session?.locale !== undefined) projectLanguage.parse(session.locale);
  return session?.history.map(entry => ({
    ...entry, config: parseLocalDraft(entry.config), lang: migrateLang(entry.lang, version),
  }));
}

type Row = Record<string, unknown>;
function clamp(value: number, min: number, max = Number.MAX_SAFE_INTEGER) {
  return Math.max(min, Math.min(max, Number.isNaN(value) ? 0 : Math.trunc(value)));
}

// Only touch paths reported by Zod. In particular, don't round valid legacy
// coordinates or change weights elsewhere in an otherwise recoverable project.
function repairConfig(config: unknown, prefix: string, changes: NumberChange[]) {
  try { parseLocalDraft(config); }
  catch (error) {
    if (!(error instanceof ZodError)) throw error;
    for (const { path } of error.issues) {
      const field = path.join(".");
      const key = path.at(-1);
      if (key === undefined) continue;
      const owner = path.slice(0, -1).reduce<unknown>((node, part) => (node as Row)?.[part], config) as Row;
      const value = owner?.[key];
      if (typeof value !== "number") continue;
      let next: number;
      if (/\.pool\.\d+\.weight$/.test(field)) next = clamp(value, 1, MAX_POOL_WEIGHT);
      else if (key === "weight" || key === "depCount" || key === "order") next = clamp(value, 1);
      else if ((key === "count" || key === "amount") && /\.(conditions|rewards)\./.test(field)) next = clamp(value, 1);
      else if (/\.pages\.\d+\.(width|height)$/.test(field)) next = clamp(value, 1);
      else if (key === "frameSize") next = clamp(value, 16, 96);
      else if (key === "radius" && owner.type === "nearby_block") next = clamp(value, 2, 8);
      else if (key === "radius" && owner.type === "enter_structure") next = clamp(value, 16, 64);
      else if (/\.conditions\.\d+\.(y|min|when\.height\.(min|max)|((when\.area\.)?(min|max)\.\d+))$/.test(field)) {
        next = clamp(value, Number.MIN_SAFE_INTEGER);
        if (key === "max" && typeof owner.min === "number") next = Math.max(next, owner.min);
        if (path.at(-2) === "max") {
          const area = path.slice(0, -2).reduce<unknown>((node, part) => (node as Row)[part], config) as { min: number[] };
          next = Math.max(next, area.min[Number(key)]);
        }
      } else continue;
      if (next === value || !Number.isSafeInteger(next)) continue;
      owner[key] = next;
      changes.push({ path: prefix + field, before: String(value), after: next });
    }
    parseLocalDraft(config);
  }
}

// Dexie returns detached copies. On confirmation read again in a single write
// transaction and require exactly the changes that the user saw.
export function repairProject(id: string, confirmed?: NumberChange[]) {
  return db.transaction(confirmed ? "rw" : "r", db.projects, db.sessions, async () => {
    const row = await db.projects.get(id);
    if (!row) throw Error(id);
    const session = await db.sessions.get(id);
    const changes: NumberChange[] = [];
    repairConfig(row.config, "", changes);
    session?.history.forEach((entry, index) => repairConfig(entry.config, `history.${index}.config.`, changes));
    const loaded = loadOrKeep(row, null);
    if (!loaded.project) throw Error(loaded.error);
    readHistory(session, row.editorSchemaVersion);
    if (confirmed && changes.length && JSON.stringify(confirmed) === JSON.stringify(changes)) {
      await db.projects.put({ ...row, updatedAt: Date.now() });
      if (session) await db.sessions.put(session);
      return { changes, saved: true };
    }
    return { changes, saved: false };
  });
}
