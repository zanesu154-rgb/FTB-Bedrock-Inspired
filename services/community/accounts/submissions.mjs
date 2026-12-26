import { discordText, status as statusOf, validId } from "../action/shared.mjs";
import { issueBody, issueMeta } from "../issue.mjs";
import { fail } from "../validation.mjs";
import { day, hmac, minute } from "./sessions.mjs";
import { hourly } from "./signIn.mjs";

const favoriteLimit = 500;
const pages = "https://zanesu154-rgb.github.io/BTB-Community";
export const anonymous = "Anonymous";
export const contactHash = (secret, email) => hmac(secret, "contact", email.trim().toLowerCase());

/** The published index, read at most once a minute. A failed read keeps the last good one. */
export function catalog({ env, http, clock }) {
  const url = (env.PAGES_BASE_URL || pages).replace(/\/+$/, "") + "/community/index.json";
  let items, at = -Infinity, running;
  return async () => {
    if (clock() - at < minute) return items;
    await (running ??= (async () => {
      try {
        const response = await http(url, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw Error("index");
        items = new Map((await response.json()).items.map((item) => [item.id, item]));
        at = clock();
      } catch {
        console.warn("Community index not read");
      } finally {
        running = undefined;
      }
    })());
    return items ?? fail("upstream_failed", 502);
  };
}

/** Deletes the uploaded files and the contact address. The pointer to the review stays for status queries. */
export async function dropFiles(store, id, record, keepContact) {
  for (const name of record.files) await store.delete(id, name);
  await store.put(id, "record.json", JSON.stringify({
    issueNumber: record.issueNumber, files: [], ...(keepContact && { contact: record.contact, meta: record.meta }),
  }));
}

export function submissions(app, { db, store, env, http, api, clock, session, items }) {
  const claimLimit = hourly(clock, 3, day);
  const known = new Map();

  async function currentStatus(row, fresh) {
    const saved = known.get(row.id);
    if (!fresh && saved && saved.until > clock()) return saved.status;
    const status = statusOf(await api("issues/" + row.issue));
    known.set(row.id, { status, until: clock() + minute });
    return status;
  }
  const label = (row, name) => api("issues/" + row.issue + "/labels", "POST", { labels: [name] });

  /** Safe to run twice, so a failed withdrawal or deletion can simply be tried again. */
  async function takeDown(row) {
    const status = await currentStatus(row, true);
    if (["pending", "approved"].includes(status)) await label(row, "removed");
    known.set(row.id, { status: status === "rejected" ? status : "removed", until: clock() + minute });
    const record = await store.record(row.id);
    if (record) await dropFiles(store, row.id, record);
  }
  async function removeName(row) {
    const issue = await api("issues/" + row.issue);
    const meta = issueMeta(issue.body);
    if (meta.author !== anonymous) {
      const { id, ...rest } = meta;
      await api("issues/" + row.issue, "PATCH", { body: issueBody(id, { ...rest, author: anonymous }) });
    }
    if (statusOf(issue) === "approved") await label(row, "refresh");
    const record = await store.record(row.id);
    if (record?.contact || (record?.meta && record.meta.author !== anonymous)) {
      const { contact, ...rest } = record;
      await store.put(row.id, "record.json", JSON.stringify({ ...rest, ...(rest.meta && { meta: { ...rest.meta, author: anonymous } }) }));
    }
  }
  const mine = (account) => db.query("select id, issue, title, created_at from submissions where account = $1 order by created_at desc limit 200", [account]);

  app.get("/api/me/submissions", async (req, reply) => {
    const { id } = await session.required(req, reply);
    const rows = await mine(id);
    const result = [];
    for (let i = 0; i < rows.length; i += 10)
      result.push(...(await Promise.all(rows.slice(i, i + 10).map(async (row) => ({
        id: row.id, title: row.title, at: row.created_at,
        // One review that cannot be read must not hide the others.
        status: await currentStatus(row).catch(() => null),
      })))));
    const claims = await db.query("select id from claims where account = $1", [id]);
    return { submissions: result, claims: claims.map((row) => row.id) };
  });
  app.post("/api/me/submissions/:id/withdraw", async (req, reply) => {
    const account = await session.required(req, reply);
    const [row] = await db.query("select id, issue from submissions where id = $1 and account = $2", [req.params.id, account.id]);
    if (!row) fail("not_found", 404);
    await takeDown(row);
    return { status: known.get(row.id).status };
  });
  app.post("/api/me/claims", async (req, reply) => {
    const account = await session.required(req, reply);
    const { id, note = "" } = req.body ?? {};
    if (!validId.test(id) || typeof note !== "string" || [...note].length > 200) fail("invalid_form");
    const record = await store.record(id);
    if (!record) fail("not_found", 404);
    const [owner] = await db.query("select account, title from submissions where id = $1", [id]);
    if (owner?.account) fail(owner.account === account.id ? "claim_yours" : "claim_taken", 409);
    if ((await db.query("select 1 as ok from claims where id = $1 and account = $2", [id, account.id])).length) return { ok: true };
    if (!env.DISCORD_WEBHOOK_URL) fail("upstream_failed", 502);
    claimLimit(account.id);
    const issue = await api("issues/" + record.issueNumber);
    const sent = await http(env.DISCORD_WEBHOOK_URL, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        allowed_mentions: { parse: [] },
        embeds: [{
          title: "申请认领 · " + discordText(owner?.title ?? record.meta?.title ?? id).slice(0, 200),
          url: issue.html_url,
          description: "账号 " + account.id + " · " + discordText(account.name ?? "未填名称") + "\n" + (discordText(note.trim()) || "没有说明"),
          fields: [{ name: "同意时运行", value: "`npm run admin --prefix services/community -- claim " + id + " " + account.id + "`" }],
        }],
      }),
    });
    if (!sent.ok) throw Error("claim notice");
    await db.query("insert into claims (id, account, note, at) values ($1, $2, $3, $4) on conflict do nothing", [id, account.id, note.trim(), clock()]);
    return { ok: true };
  });

  app.get("/api/me/favorites", async (req, reply) => {
    const { id } = await session.required(req, reply);
    return { limit: favoriteLimit, favorites: await db.query("select item as id, title, at from favorites where account = $1 order by at desc", [id]) };
  });
  app.put("/api/me/favorites/:id", async (req, reply) => {
    const account = await session.required(req, reply);
    const item = (await items()).get(req.params.id);
    if (!item) fail("not_found", 404);
    await db.tx(async (query) => {
      await query("select 1 from accounts where id = $1 for update", [account.id]);
      await query("insert into favorites (account, item, title, at) values ($1, $2, $3, $4) on conflict (account, item) do nothing", [account.id, item.id, item.title, clock()]);
      const [{ count }] = await query("select count(*)::int as count from favorites where account = $1", [account.id]);
      if (count > favoriteLimit) fail("favorites_full", 409);
    });
    return { ok: true };
  });
  app.delete("/api/me/favorites/:id", async (req, reply) => {
    const { id } = await session.required(req, reply);
    await db.query("delete from favorites where account = $1 and item = $2", [id, req.params.id]);
    return { ok: true };
  });

  return {
    mine,
    /** Before an account goes. The name leaves every review; published work stays or goes as chosen. */
    async settle(account, choice) {
      const rows = await db.query("select id, issue from submissions where account = $1", [account.id]);
      if (!rows.length) return;
      if (!["remove", "keep"].includes(choice)) fail("choose_submissions", 409);
      for (const row of rows) {
        if (choice === "remove") await takeDown(row);
        await removeName(row);
      }
    },
  };
}

/** Public: who made what, for published work only. Pending and rejected posts are never linked to a person. */
export function authors(app, { db, items, ready }) {
  const published = async () => {
    if (!ready) fail("accounts_unavailable", 503);
    const ids = [...(await items()).keys()];
    return db.query(
      `select s.id, a.id as account, a.name, a.bio from submissions s join accounts a on a.id = s.account
       where s.id = any($1) and not a.disabled and a.name is not null`,
      [ids],
    );
  };
  app.get("/api/authors", async (_, reply) => {
    const rows = await published();
    reply.header("Cache-Control", "public, max-age=60");
    return { items: Object.fromEntries(rows.map((row) => [row.id, row.account])), names: Object.fromEntries(rows.map((row) => [row.account, row.name])) };
  });
  app.get("/api/users/:id", async (req, reply) => {
    const rows = (await published()).filter((row) => row.account === req.params.id);
    if (!rows.length) fail("not_found", 404);
    reply.header("Cache-Control", "public, max-age=60");
    return { id: rows[0].account, name: rows[0].name, bio: rows[0].bio, items: rows.map((row) => row.id) };
  });
}
