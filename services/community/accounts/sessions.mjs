import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { fail } from "../validation.mjs";

export const minute = 60000;
export const day = 86400000;
const life = 30 * day;
const recent = 10 * minute;
export const sessionCookie = "__Host-btb_session";
export const oauthCookie = "__Host-btb_oauth";

export const token = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (text) => createHash("sha256").update(text).digest("hex");
export const hmac = (secret, ...parts) => createHmac("sha256", secret).update(JSON.stringify(parts)).digest("base64url");
export const same = (a, b) => {
  const [x, y] = [a, b].map((text) => createHash("sha256").update(String(text)).digest());
  return timingSafeEqual(x, y);
};

export function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
}
export function setCookie(reply, name, value, seconds) {
  const old = reply.getHeader("Set-Cookie");
  const next = `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
  reply.removeHeader("Set-Cookie");
  reply.header("Set-Cookie", [...[old ?? []].flat().filter((row) => !row.startsWith(name + "=")), next]);
}

export function sessions({ db, clock }) {
  /** The signed-in account, or null. */
  async function current(req, reply) {
    const value = readCookie(req, sessionCookie);
    if (!value) return null;
    const hash = sha256(value);
    const now = clock();
    const [row] = await db.query(
      `select s.hash, s.expires_at, s.verified_at, a.id, a.name, a.bio, a.auto_backup, a.created_at
       from sessions s join accounts a on a.id = s.account
       where s.hash = $1 and s.expires_at > $2 and not a.disabled`,
      [hash, now],
    );
    if (!row) {
      setCookie(reply, sessionCookie, "", 0);
      return null;
    }
    // Renew at most once a day.
    if (row.expires_at < now + life - day) {
      await db.query("update sessions set expires_at = $2 where hash = $1", [hash, now + life]);
      setCookie(reply, sessionCookie, value, life / 1000);
    }
    return row;
  }
  async function required(req, reply) {
    return (await current(req, reply)) ?? fail("signed_out", 401);
  }
  return {
    current,
    required,
    verified: (account) => account.verified_at > clock() - recent,
    async verifiedRecently(req, reply) {
      const account = await required(req, reply);
      if (account.verified_at <= clock() - recent) fail("verify_again", 403);
      return account;
    },
    async start(reply, account, query = db.query) {
      const value = token(), now = clock();
      await query(
        "insert into sessions (hash, account, created_at, expires_at, verified_at) values ($1, $2, $3, $4, $3)",
        [sha256(value), account, now, now + life],
      );
      setCookie(reply, sessionCookie, value, life / 1000);
    },
    verify: (hash) => db.query("update sessions set verified_at = $2 where hash = $1", [hash, clock()]),
    async end(req, reply, all) {
      const value = readCookie(req, sessionCookie);
      if (value) {
        if (all)
          await db.query("delete from sessions where account = (select account from sessions where hash = $1)", [sha256(value)]);
        else await db.query("delete from sessions where hash = $1", [sha256(value)]);
      }
      setCookie(reply, sessionCookie, "", 0);
    },
  };
}
