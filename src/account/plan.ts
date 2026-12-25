/** What this browser has already sent, per account. Kept apart from the projects, so losing it only means sending again. */
export type Sent = { updatedAt: number; hash?: string; problem?: string };
export type Ledger = { sent: Record<string, Sent>; removed: string[]; lastSaved?: number };
export type Listed = { id: string; createdAt: number; updatedAt: number };

export const fileLimit = 10 * 1024 ** 2;
export const emptyLedger = (): Ledger => ({ sent: {}, removed: [] });

/** Projects with something new, newest first. One that was never edited (the sample, a fresh restore) is not sent. */
export function pending(projects: Listed[], ledger: Ledger) {
  return projects
    .filter(row => ledger.sent[row.id] ? ledger.sent[row.id].updatedAt !== row.updatedAt : row.updatedAt !== row.createdAt)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Scrolling and zooming are part of the file but not a change. */
export async function contentHash(text: string) {
  const { view: _view, ...content } = JSON.parse(text);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(content)));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function readLedger(raw: string | null): Ledger {
  try {
    const data = JSON.parse(raw ?? "");
    if (data && typeof data.sent === "object" && data.sent && Array.isArray(data.removed)) return data;
  } catch { /* Start over: the service skips what it already has. */ }
  return emptyLedger();
}
