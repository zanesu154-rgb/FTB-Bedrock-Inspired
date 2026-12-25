import { fail } from "../validation.mjs";
import { day, sha256, token } from "./sessions.mjs";
import { hourly } from "./signIn.mjs";

export const fileLimit = 10 * 1024 ** 2;
export const accountLimit = 200 * 1024 ** 2;
const latest = 5;
const days = 7;
const validProject = /^[\w-]{1,64}$/;
const fileKey = (account, id) => "backups/" + account + "/" + id + ".json";

/** Versions to drop: everything except the newest five and the newest of each of the last seven days. */
export function surplus(rows, now) {
  const sorted = [...rows].sort((a, b) => b.created_at - a.created_at);
  const seen = new Set();
  return sorted.filter((row, index) => {
    const date = Math.floor(row.created_at / day);
    const first = !seen.has(date);
    seen.add(date);
    return index >= latest && !(first && date > Math.floor(now / day) - days);
  });
}

export function backups(app, { db, store, clock, session }) {
  const limit = hourly(clock, 240);
  const retire = (query, rows, account) =>
    rows.length &&
    query(
      `with gone as (delete from project_backups where id = any($1) and account = $2 returning id)
       insert into dead_files (key, at) select 'backups/' || $2 || '/' || id || '.json', $3 from gone on conflict do nothing`,
      [rows.map((row) => row.id), account, clock()],
    );

  app.get("/api/me/backups", async (req, reply) => {
    const { id } = await session.required(req, reply);
    const rows = await db.query(
      "select id, project, name, size, hash, created_at, delete_after from project_backups where account = $1 order by created_at desc",
      [id],
    );
    const projects = new Map();
    for (const row of rows) {
      if (!projects.has(row.project))
        projects.set(row.project, { project: row.project, name: row.name, hash: row.hash, deleteAfter: row.delete_after ?? undefined, versions: [] });
      projects.get(row.project).versions.push({ id: row.id, size: row.size, at: row.created_at });
    }
    return { used: rows.reduce((sum, row) => sum + row.size, 0), limit: accountLimit, projects: [...projects.values()] };
  });

  app.register(async (scope) => {
    scope.removeContentTypeParser("application/json");
    scope.addContentTypeParser("application/json", { parseAs: "buffer", bodyLimit: fileLimit }, (_, body, done) => done(null, body));
    scope.put("/api/me/backups/:project", { bodyLimit: fileLimit }, async (req, reply) => {
      const { id: account } = await session.required(req, reply);
      const { project } = req.params;
      if (!validProject.test(project)) fail("invalid_form");
      limit(account);
      let data;
      try {
        data = JSON.parse(req.body);
      } catch {}
      if (!data || typeof data !== "object" || typeof data.name !== "string" || !data.config) fail("invalid_backup");
      // Scrolling and zooming are saved in the file but are not a change.
      const { view, ...content } = data;
      const hash = sha256(JSON.stringify(content));
      const newest = "select hash from project_backups where account = $1 and project = $2 order by created_at desc limit 1";
      const [old] = await db.query(newest, [account, project]);
      if (old?.hash === hash) {
        await db.query("update project_backups set delete_after = null where account = $1 and project = $2", [account, project]);
        return { saved: false };
      }
      const id = token(12), key = fileKey(account, id), now = clock();
      // Listed as dead until the row exists, so a crash in between leaves nothing behind.
      await db.query("insert into dead_files (key, at) values ($1, $2)", [key, now]);
      await store.putFile(key, req.body);
      await db.tx(async (query) => {
        await query("select 1 from accounts where id = $1 for update", [account]);
        await query("update project_backups set delete_after = null where account = $1 and project = $2", [account, project]);
        await query(
          "insert into project_backups (id, account, project, name, size, hash, created_at) values ($1, $2, $3, $4, $5, $6, $7)",
          [id, account, project, [...data.name].slice(0, 200).join("") || "BTB", req.body.length, hash, now],
        );
        await query("delete from dead_files where key = $1", [key]);
        const rows = await query("select id, created_at from project_backups where account = $1 and project = $2", [account, project]);
        await retire(query, surplus(rows, now), account);
        const [{ used }] = await query("select coalesce(sum(size), 0)::bigint as used from project_backups where account = $1", [account]);
        if (used > accountLimit) fail("storage_full", 413);
      });
      return { saved: true, id, at: now };
    });
  });

  async function version(req, reply) {
    const { id } = await session.required(req, reply);
    const [row] = await db.query("select id from project_backups where id = $1 and account = $2 and project = $3", [req.params.version, id, req.params.project]);
    if (!row) fail("not_found", 404);
    return { account: id, row };
  }
  app.get("/api/me/backups/:project/:version", async (req, reply) => {
    const { account, row } = await version(req, reply);
    const file = await store.getFile(fileKey(account, row.id));
    if (!file) fail("not_found", 404);
    return reply.header("Content-Type", "application/json").header("Cache-Control", "no-store").send(file);
  });
  app.delete("/api/me/backups/:project/:version", async (req, reply) => {
    const { account, row } = await version(req, reply);
    await db.tx((query) => retire(query, [row], account));
    return { ok: true };
  });
  // The project was deleted in the browser. Its backups stay for 30 days, or go at once with ?now=1.
  app.delete("/api/me/backups/:project", async (req, reply) => {
    const { id } = await session.required(req, reply);
    if (req.query.now === "1")
      await db.tx(async (query) =>
        retire(query, await query("select id from project_backups where account = $1 and project = $2", [id, req.params.project]), id),
      );
    else
      await db.query(
        "update project_backups set delete_after = $3 where account = $1 and project = $2 and delete_after is null",
        [id, req.params.project, clock() + 30 * day],
      );
    return { ok: true };
  });
}
