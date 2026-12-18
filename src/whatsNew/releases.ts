import { version } from "../../package.json";
import type { SiteLocale } from "../i18n/registry";

export type Release = { version: string; date: string; items: Partial<Record<SiteLocale, string[]>> };
export const files = import.meta.glob<Release>("./*.json", { eager: true, import: "default" });
export const currentVersion = version;
const seenKey = "tzgq.seenVersion";

export function compareVersion(a: string, b: string) {
  const right = b.split(".").map(Number);
  for (const [i, part] of a.split(".").entries()) {
    const difference = Number(part) - right[i];
    if (difference) return difference;
  }
  return 0;
}

export function requireRelease(entries: Record<string, Release>, current: string) {
  const entry = entries[`./${current}.json`];
  if (entry?.version !== current) throw Error(`Missing src/whatsNew/${current}.json`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || !entry.items.zh_CN?.length || !entry.items.en_US?.length)
    throw Error(`Unfinished release notes for ${current}`);
  return entry;
}

export const history = Object.values(files)
  .filter(note => compareVersion(note.version, version) <= 0 && note.items.en_US?.length)
  .sort((a, b) => compareVersion(b.version, a.version));

export function unread(notes: Release[], seen: string) {
  const pending = notes.filter(note => compareVersion(note.version, seen) > 0);
  return { entries: pending.slice(0, 5), earlier: pending.length > 5 };
}

export function markSeen() {
  try {
    const seen = localStorage.getItem(seenKey);
    if (!seen || compareVersion(seen, version) <= 0) localStorage.setItem(seenKey, version);
  } catch { /* Storage may be unavailable. */ }
}

// Capture before mounting the editor, which can persist default preferences.
export function hasLegacySettings() {
  try {
    return Object.keys(localStorage).some(key =>
      (key.startsWith("tzgq.") && key !== seenKey) ||
      key === "btb.tour.v1.seen" || key === "btb.editorTheme");
  } catch { return false; }
}

export function startupNotes(blocked: boolean, returning: boolean) {
  try {
    const seen = localStorage.getItem(seenKey) ?? (returning ? "1.3.0" : null);
    if (!seen || !/^\d+\.\d+\.\d+$/.test(seen)) {
      localStorage.setItem(seenKey, version);
    } else if (!blocked && compareVersion(version, seen) > 0) {
      return unread(history, seen);
    }
  } catch { /* The menu remains available without storage. */ }
}
