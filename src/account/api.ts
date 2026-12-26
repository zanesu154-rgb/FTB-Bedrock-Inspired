import type { SiteLocale } from "../i18n/registry";

/** docs/spec/accounts.md. Only the new address is built with it: the cookie works there and nowhere else. */
const given = typeof window === "undefined" ? undefined : (window as { __btbAccounts?: string }).__btbAccounts;
export const ACCOUNTS = (given ?? import.meta.env.VITE_ACCOUNTS_API ?? "").replace(/\/$/, "");

export type Account = {
  id: string; name: string | null; bio: string; autoBackup: boolean; createdAt: number;
  email: string | null; discord: boolean; verified: boolean;
};
export type Methods = { email: boolean; discord: boolean };
export type Version = { id: string; size: number; at: number };
export type CloudProject = { project: string; name: string; deleteAfter?: number; versions: Version[] };
export type CloudBackups = { used: number; limit: number; projects: CloudProject[] };
export type Post = { id: string; title: string; at: number; status: "pending" | "approved" | "rejected" | "removed" | null };
export type Purpose = "login" | "link" | "confirm";

export class AccountError extends Error {
  constructor(readonly code: string) { super(code); }
}

async function request(method: string, path: string, body?: unknown, timeout = 20000) {
  let response: Response;
  try {
    response = await fetch(ACCOUNTS + "/api/" + path, {
      // The public lists do not take the cookie, and a browser may keep them for a minute.
      method, ...(/^(me|auth)\b/.test(path) ? { credentials: "include", cache: "no-store" } as const : { credentials: "omit" } as const), signal: AbortSignal.timeout(timeout),
      ...(body === undefined ? {} : {
        headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    });
  } catch { throw new AccountError("network"); }
  if (response.ok) return response;
  const data: { error?: unknown } | null = await response.json().catch(() => null);
  throw new AccountError(typeof data?.error === "string" ? data.error : "network");
}
const json = async <T>(method: string, path: string, body?: unknown, timeout?: number) =>
  await (await request(method, path, body, timeout)).json() as T;
const at = (...parts: string[]) => "me/backups/" + parts.map(encodeURIComponent).join("/");

export const accountApi = {
  me: () => json<{ methods: Methods; account: Account | null }>("GET", "me"),
  update: (change: { name?: string; bio?: string; autoBackup?: boolean }) => json<{ account: Account }>("PATCH", "me", change),
  sendCode: (body: { email?: string; purpose: Purpose; locale: SiteLocale; captcha?: string }) =>
    json<{ challenge: string }>("POST", "auth/email/start", body, 30000),
  verifyCode: (challenge: string, code: string) => json<{ created: boolean }>("POST", "auth/email/verify", { challenge, code }),
  discord: (purpose: Purpose, page: "editor" | "community") => `${ACCOUNTS}/api/auth/discord/start?purpose=${purpose}&page=${page}`,
  signOut: (all = false) => json("POST", "auth/logout", { all }),
  unlink: (type: "email" | "discord") => json("DELETE", "me/identities/" + type),
  exportData: async () => (await request("GET", "me/export")).blob(),
  remove: (submissions: "remove" | "keep") => json("DELETE", "me", { submissions }, 280000),
  submissions: () => json<{ submissions: Post[]; claims: string[] }>("GET", "me/submissions", undefined, 60000),
  withdraw: (id: string) => json<{ status: Post["status"] }>("POST", `me/submissions/${id}/withdraw`, {}, 60000),
  claim: (id: string, note: string) => json("POST", "me/claims", { id, note }),
  favorites: () => json<{ favorites: { id: string; title: string; at: number }[] }>("GET", "me/favorites"),
  favorite: (id: string, on: boolean) => json(on ? "PUT" : "DELETE", "me/favorites/" + id),
  authors: () => json<{ items: Record<string, string>; names: Record<string, string> }>("GET", "authors"),
  author: (id: string) => json<{ id: string; name: string; bio: string; items: string[] }>("GET", "users/" + encodeURIComponent(id)),
  backups: () => json<CloudBackups>("GET", "me/backups"),
  save: (project: string, text: string) => json<{ saved: boolean }>("PUT", at(project), text, 280000),
  read: async (project: string, version: string) => (await request("GET", at(project, version), undefined, 280000)).text(),
  removeVersion: (project: string, version: string) => json("DELETE", at(project, version)),
  removeProject: (project: string, now = false) => json("DELETE", at(project) + (now ? "?now=1" : "")),
};
