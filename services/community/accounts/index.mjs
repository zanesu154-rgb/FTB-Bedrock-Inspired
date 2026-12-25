import { fail } from "../validation.mjs";
import { backups } from "./backups.mjs";
import { biography, displayName } from "./names.mjs";
import { sessions } from "./sessions.mjs";
import { signIn } from "./signIn.mjs";
import { upkeep } from "./upkeep.mjs";

/** docs/spec/accounts.md. Without a database the routes answer accounts_unavailable and the rest keeps working. */
export function registerAccounts(app, { db, store, env, http, clock, captcha }) {
  const site = (env.SITE_ORIGIN || "https://beatthebedrock.com").replace(/\/$/, "");
  const ready = !!(db && env.AUTH_SECRET?.length >= 32);
  const methods = {
    email: ready && !!(env.RESEND_API_KEY && env.EMAIL_FROM),
    discord: ready && !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET),
  };

  app.register(async (scope) => {
    scope.addHook("onRequest", async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const { origin } = req.headers;
      // Page loads of the Discord routes send no Origin. Everything that changes data must come from the site.
      if (origin ? origin !== site : req.method !== "GET") fail("origin_denied", 403);
      if (origin) reply.header("Access-Control-Allow-Credentials", "true");
      if (!ready && !req.url.startsWith("/api/auth/discord/")) fail("accounts_unavailable", 503);
    });
    scope.addHook("preValidation", async (req) => {
      const type = req.headers["content-type"];
      if (req.body != null && !/^application\/json\b/i.test(type ?? "")) fail("invalid_form");
    });
    const session = sessions({ db, clock });
    const context = { db, store, env, http, clock, captcha, session, methods, site };
    signIn(scope, context);
    backups(scope, context);

    const identities = (id) => db.query("select type, value, created_at from identities where account = $1 order by type", [id]);
    async function view(account) {
      const rows = await identities(account.id);
      return {
        id: account.id,
        name: account.name,
        bio: account.bio,
        autoBackup: account.auto_backup,
        createdAt: account.created_at,
        email: rows.find((row) => row.type === "email")?.value ?? null,
        discord: rows.some((row) => row.type === "discord"),
        verified: session.verified(account),
      };
    }
    scope.get("/api/me", async (req, reply) => {
      const account = await session.current(req, reply);
      return { methods, account: account && (await view(account)) };
    });
    scope.patch("/api/me", async (req, reply) => {
      const account = await session.required(req, reply);
      const { name = account.name, bio = account.bio, autoBackup = account.auto_backup } = req.body ?? {};
      const next = { name: name === account.name ? name : displayName(name), bio: biography(bio), auto_backup: autoBackup };
      if (next.name === null && name !== null) fail("invalid_name");
      if (next.bio === null || typeof autoBackup !== "boolean") fail("invalid_form");
      await db.query("update accounts set name = $2, bio = $3, auto_backup = $4 where id = $1", [account.id, next.name, next.bio, next.auto_backup]);
      return { account: await view({ ...account, ...next }) };
    });
    scope.delete("/api/me/identities/:type", async (req, reply) => {
      const account = await session.verifiedRecently(req, reply);
      await db.tx(async (query) => {
        // The lock keeps two requests from removing both methods.
        await query("select 1 from accounts where id = $1 for update", [account.id]);
        const rows = await query("select type from identities where account = $1", [account.id]);
        if (!rows.some((row) => row.type === req.params.type)) fail("not_found", 404);
        if (rows.length < 2) fail("last_method", 409);
        await query("delete from identities where account = $1 and type = $2", [account.id, req.params.type]);
      });
      return { ok: true };
    });
    scope.get("/api/me/export", async (req, reply) => {
      const account = await session.required(req, reply);
      const [methodsUsed, open, files] = await Promise.all([
        identities(account.id),
        db.query("select created_at, expires_at from sessions where account = $1", [account.id]),
        db.query("select project, name, size, created_at from project_backups where account = $1 order by created_at", [account.id]),
      ]);
      const { id, name, bio, auto_backup, created_at } = account;
      return { account: { id, name, bio, auto_backup, created_at }, signInMethods: methodsUsed, sessions: open, projectBackups: files };
    });
    scope.delete("/api/me", async (req, reply) => {
      const account = await session.verifiedRecently(req, reply);
      await db.tx(async (query) => {
        await query("select 1 from accounts where id = $1 for update", [account.id]);
        // Codes hold the address too.
        await query("delete from login_codes where account = $1 or email in (select value from identities where account = $1 and type = 'email')", [account.id]);
        await query(
          `insert into dead_files (key, at) select 'backups/' || account || '/' || id || '.json', 0
           from project_backups where account = $1 on conflict do nothing`,
          [account.id],
        );
        await query("delete from accounts where id = $1", [account.id]);
      });
      await session.end(req, reply);
      void run();
      return { ok: true };
    });

    let running;
    const run = () =>
      (running ??= upkeep({ db, store, clock })
        .catch((error) => console.warn("Account upkeep deferred", error.publicCode ?? error.name))
        .finally(() => (running = undefined)));
    if (ready) {
      let timer;
      scope.addHook("onReady", async () => {
        if (env.NODE_ENV === "test") return;
        void run();
        timer = setInterval(run, 3600000);
        timer.unref();
      });
      scope.addHook("onClose", async () => {
        clearInterval(timer);
        await running;
        await db.close();
      });
    }
  });
  return methods;
}
