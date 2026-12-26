import { randomInt, createHash } from "node:crypto";
import { fail } from "../validation.mjs";
import { clientIP } from "../uses.mjs";
import { displayName } from "./names.mjs";
import { mailLocales, sendCode } from "./mail.mjs";
import { day, hmac, minute, oauthCookie, readCookie, same, setCookie, token } from "./sessions.mjs";

const purposes = ["login", "link", "confirm"];
const pages = { editor: "/", community: "/community/" };
const codeLife = 10 * minute;

export function cleanEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>"(),:;\\[\]]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) ? email : null;
}

export function hourly(clock, max, span = 60 * minute) {
  const visits = new Map();
  let sweep = 0;
  return (key) => {
    const now = clock();
    if (now >= sweep) {
      for (const [id, times] of visits) if (times.at(-1) <= now - span) visits.delete(id);
      sweep = now + span;
    }
    const recent = (visits.get(key) ?? []).filter((at) => at > now - span);
    if (recent.length >= max) fail("rate_limited", 429);
    visits.set(key, [...recent, now]);
  };
}

export function signIn(app, { db, env, http, clock, session, captcha, methods, site, adopt }) {
  const sendLimit = hourly(clock, 10);
  const tryLimit = hourly(clock, 60);
  const oauthLimit = hourly(clock, 30);
  const daily = Number(env.EMAIL_DAILY_LIMIT) || 100;
  let alerted;

  /**
   * One rule for both methods. Returns { account, created }.
   * Accounts are never merged: an identity that belongs to someone else is refused.
   */
  async function accept(reply, type, value, purpose, signedIn, name) {
    const now = clock();
    if (purpose === "confirm") {
      const [own] = await db.query("select 1 as ok from identities where account = $1 and type = $2 and value = $3", [signedIn.id, type, value]);
      if (!own) fail("other_account", 409);
      await session.verify(signedIn.hash);
      return { created: false };
    }
    if (purpose === "link") {
      await db.tx(async (query) => {
        const [row] = await query(
          `insert into identities (account, type, value, created_at) values ($1, $2, $3, $4)
           on conflict do nothing returning account`,
          [signedIn.id, type, value, now],
        );
        if (row) return;
        const [owner] = await query("select account from identities where type = $1 and value = $2", [type, value]);
        if (owner?.account !== signedIn.id) fail(owner ? "identity_taken" : "already_linked", 409);
      });
      if (type === "email") await adopt(db.query, signedIn.id, value);
      return { created: false };
    }
    return db.tx(async (query) => {
      // Two first sign-ins at once must not make two accounts.
      await query("select pg_advisory_xact_lock(hashtext($1))", [type + ":" + value]);
      let [row] = await query(
        "select a.id, a.disabled from identities i join accounts a on a.id = i.account where i.type = $1 and i.value = $2",
        [type, value],
      );
      const created = !row;
      if (created) {
        row = { id: token(12) };
        await query("insert into accounts (id, name, created_at) values ($1, $2, $3)", [row.id, displayName(name), now]);
        await query("insert into identities (account, type, value, created_at) values ($1, $2, $3, $4)", [row.id, type, value, now]);
      }
      if (row.disabled) fail("account_disabled", 403);
      if (signedIn) await query("delete from sessions where hash = $1", [signedIn.hash]);
      await session.start(reply, row.id, query);
      if (type === "email") await adopt(query, row.id, value);
      return { created };
    });
  }

  async function signedInFor(purpose, req, reply) {
    if (purpose === "login") return session.current(req, reply);
    return purpose === "link" ? session.verifiedRecently(req, reply) : session.required(req, reply);
  }

  function warn(count) {
    const today = Math.floor(clock() / day);
    if (count < daily * 0.8 || alerted === today || !env.DISCORD_WEBHOOK_URL) return;
    alerted = today;
    void http(env.DISCORD_WEBHOOK_URL, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: `今天已发出 ${count} 封验证邮件，上限 ${daily} 封。`, allowed_mentions: { parse: [] } }),
    }).catch(() => console.warn("Mail alert failed"));
  }

  app.post("/api/auth/email/start", async (req, reply) => {
    if (!methods.email) fail("email_unavailable", 503);
    const { purpose = "login", locale, captcha: answer } = req.body ?? {};
    if (!purposes.includes(purpose)) fail("invalid_form");
    sendLimit(clientIP(req));
    const signedIn = await signedInFor(purpose, req, reply);
    let email = cleanEmail(req.body?.email);
    if (purpose === "confirm")
      email = (await db.query("select value from identities where account = $1 and type = 'email'", [signedIn.id]))[0]?.value;
    if (!email) fail("invalid_email");
    // Do not spend a mail on a link that cannot succeed.
    if (purpose === "link" && (await db.query("select 1 as ok from identities where account = $1 and type = 'email'", [signedIn.id])).length)
      fail("already_linked", 409);
    if (purpose === "login" && !(typeof answer === "string" && answer && (await captcha(answer)))) fail("captcha_failed", 403);

    const challenge = token(18), code = String(randomInt(1000000)).padStart(6, "0"), now = clock();
    const count = await db.tx(async (query) => {
      await query("select pg_advisory_xact_lock(1)");
      const [sent] = await query(
        `select count(*) filter (where created_at >= $1)::int as today,
                count(*) filter (where email = $2 and created_at > $3)::int as hour,
                count(*) filter (where email = $2 and created_at > $4)::int as minute
         from login_codes`,
        [now - (now % day), email, now - 60 * minute, now - minute],
      );
      if (sent.today >= daily) fail("email_daily_limit", 429);
      if (sent.minute >= 1) fail("email_wait", 429);
      if (sent.hour >= 5) fail("rate_limited", 429);
      await query("update login_codes set used = true where email = $1 and purpose = $2", [email, purpose]);
      await query(
        "insert into login_codes (challenge, email, purpose, account, hash, created_at) values ($1, $2, $3, $4, $5, $6)",
        [challenge, email, purpose, purpose === "login" ? null : signedIn.id, hmac(env.AUTH_SECRET, challenge, email, code), now],
      );
      return sent.today + 1;
    });
    try {
      await sendCode({ env, http }, { email, locale: mailLocales.includes(locale) ? locale : "en_US", code, key: challenge });
    } catch (error) {
      console.error("Mail failed", error.message.startsWith("mail ") ? error.message : error.name);
      await db.query("delete from login_codes where challenge = $1", [challenge]);
      fail("email_failed", 502);
    }
    warn(count);
    return { challenge };
  });

  app.post("/api/auth/email/verify", async (req, reply) => {
    tryLimit(clientIP(req));
    const { challenge, code } = req.body ?? {};
    if (typeof challenge !== "string" || typeof code !== "string" || !/^\d{6}$/.test(code)) fail("code_wrong");
    // Counting the try and reading the code are one statement, so parallel guesses cannot pass the limit.
    const [row] = await db.query(
      `update login_codes set attempts = attempts + 1
       where challenge = $1 and not used and attempts < 5 and created_at > $2
       returning email, purpose, account, hash, attempts`,
      [challenge, clock() - codeLife],
    );
    if (!row) fail("code_expired");
    if (!same(row.hash, hmac(env.AUTH_SECRET, challenge, row.email, code))) fail(row.attempts >= 5 ? "code_expired" : "code_wrong");
    const signedIn = await signedInFor(row.purpose, req, reply);
    if (row.account && row.account !== signedIn.id) fail("code_expired");
    const [mine] = await db.query("update login_codes set used = true where challenge = $1 and not used returning challenge", [challenge]);
    if (!mine) fail("code_expired");
    return { ok: true, ...(await accept(reply, "email", row.email, row.purpose, signedIn)) };
  });

  const callback = (env.API_ORIGIN || "https://api.beatthebedrock.com").replace(/\/$/, "") + "/api/auth/discord/callback";
  const back = (reply, page, result) => reply.code(302).header("Location", site + pages[page] + "?account=" + result).send();
  // Page loads cannot read a JSON error, so every outcome returns to the site with a fixed word.
  const words = {
    identity_taken: "taken", already_linked: "linked", other_account: "other", account_disabled: "disabled",
    verify_again: "verify", signed_out: "signed_out", rate_limited: "busy", accounts_unavailable: "unavailable",
  };
  const guarded = (run) => async (req, reply) => {
    const page = Object.hasOwn(pages, req.query.page) ? req.query.page : "editor";
    reply.header("Cache-Control", "no-store");
    try {
      return await run(req, reply, page);
    } catch (error) {
      if (!error.publicCode) console.error("Discord sign-in failed", error.name);
      return back(reply, req.oauthPage ?? page, words[error.publicCode] ?? "failed");
    }
  };

  app.get("/api/auth/discord/start", guarded(async (req, reply, page) => {
    const purpose = req.query.purpose ?? "login";
    if (!methods.discord || !purposes.includes(purpose)) return back(reply, page, "unavailable");
    oauthLimit(clientIP(req));
    const signedIn = await signedInFor(purpose, req, reply);
    const state = token(18), verifier = token(48);
    const body = Buffer.from(JSON.stringify({ state, verifier, purpose, page, session: signedIn?.hash ?? "", until: clock() + codeLife })).toString("base64url");
    setCookie(reply, oauthCookie, body + "." + hmac(env.AUTH_SECRET, "oauth", body), codeLife / 1000);
    const url = new URL("https://discord.com/oauth2/authorize");
    url.search = new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID, redirect_uri: callback, response_type: "code", scope: "identify", state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
      prompt: purpose === "login" ? "none" : "consent",
    });
    return reply.code(302).header("Location", url.href).send();
  }));

  app.get("/api/auth/discord/callback", guarded(async (req, reply, page) => {
    const [body, mark] = (readCookie(req, oauthCookie) ?? "").split(".");
    // One use only, whatever happens next.
    setCookie(reply, oauthCookie, "", 0);
    if (!methods.discord || !body || !mark || !same(mark, hmac(env.AUTH_SECRET, "oauth", body))) return back(reply, page, "failed");
    const saved = JSON.parse(Buffer.from(body, "base64url").toString());
    req.oauthPage = saved.page;
    if (saved.until <= clock() || typeof req.query.state !== "string" || !same(req.query.state, saved.state)) return back(reply, saved.page, "failed");
    if (req.query.error) return back(reply, saved.page, req.query.error === "access_denied" ? "cancelled" : "failed");
    if (typeof req.query.code !== "string") return back(reply, saved.page, "failed");
    const signedIn = await signedInFor(saved.purpose, req, reply);
    if (saved.purpose !== "login" && signedIn.hash !== saved.session) return back(reply, saved.page, "failed");
    const response = await http("https://discord.com/api/oauth2/token", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code",
        code: req.query.code, redirect_uri: callback, code_verifier: saved.verifier,
      }),
    });
    if (!response.ok) throw Error("discord token");
    const { access_token } = await response.json();
    const profile = await http("https://discord.com/api/users/@me", {
      signal: AbortSignal.timeout(10000), headers: { Authorization: "Bearer " + access_token },
    });
    if (!profile.ok) throw Error("discord profile");
    const user = await profile.json();
    if (!/^\d{5,25}$/.test(user.id)) throw Error("discord id");
    const { created } = await accept(reply, "discord", user.id, saved.purpose, signedIn, user.global_name || user.username);
    return back(reply, saved.page, created ? "new" : saved.purpose === "login" ? "ok" : saved.purpose === "link" ? "added" : "confirmed");
  }));

  app.post("/api/auth/logout", async (req, reply) => {
    await session.end(req, reply, req.body?.all === true);
    return { ok: true };
  });
}
