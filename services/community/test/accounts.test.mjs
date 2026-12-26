import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import JSZip from "jszip";
import { createApp } from "../app.mjs";
import { cleanup } from "../storage.mjs";
import { issueMeta } from "../issue.mjs";
import { connect, database } from "../accounts/db.mjs";
import { displayName, biography } from "../accounts/names.mjs";
import { codeMail, mailLocales } from "../accounts/mail.mjs";
import { surplus } from "../accounts/backups.mjs";
import { restore, upkeep } from "../accounts/upkeep.mjs";
import { admin } from "../admin.mjs";

const day = 86400000, minute = 60000;
const site = "https://beatthebedrock.com";
const settings = {
  NODE_ENV: "test", BTB_Community: "mock", HCAPTCHA_SECRET: "test", AUTH_SECRET: "s".repeat(32), RESEND_API_KEY: "mail-key",
  EMAIL_FROM: "BTB <code@mail.test>", EMAIL_DAILY_LIMIT: "10", DISCORD_CLIENT_ID: "123", DISCORD_CLIENT_SECRET: "discord-secret",
  DISCORD_WEBHOOK_URL: "https://hook.test/x",
};
// TEST_DATABASE_URL runs the same tests on a real server through the pool.
const real = process.env.TEST_DATABASE_URL;
const db = real ? connect(real) : database(new PGlite());
const apps = [];
const logs = [];
for (const level of ["error", "warn", "log"]) vi.spyOn(console, level).mockImplementation((...row) => logs.push(row.join(" ")));

beforeEach(() => db.query("truncate accounts, identities, sessions, login_codes, project_backups, dead_files, submissions, claims, favorites"));
afterEach(async () => { for (const app of apps.splice(0)) await app.close(); });
afterAll(() => db.close());

async function service({ env = {}, database: source = db } = {}) {
  let now = Date.UTC(2026, 11, 26, 3);
  let ip = 0;
  const files = new Map(), mails = [], hooks = [], calls = [];
  const world = { mailStatus: 200, captcha: true, discordUser: { id: "111222333", username: "miner", global_name: "Miner Joe" }, tokenStatus: 200, putFails: false };
  const issues = new Map(), releases = new Set(), objects = new Map();
  const api = async (path, method = "GET", data) => {
    if (world.githubDown) throw Error("github");
    if (path === "issues" && method === "POST") {
      const issue = { ...data, number: issues.size + 1, state: "open", html_url: "https://github.test/" + (issues.size + 1), created_at: "2026-12-20T00:00:00Z", labels: data.labels.map((name) => ({ name })) };
      issues.set(issue.number, issue);
      return issue;
    }
    if (path.startsWith("releases/tags/")) return releases.has(path.slice(18)) ? { draft: false } : null;
    const [, number, labels] = /^issues\/(\d+)(\/labels)?$/.exec(path);
    const issue = issues.get(+number);
    if (labels) issue.labels.push(...data.labels.map((name) => ({ name })));
    else if (method === "PATCH") Object.assign(issue, data);
    return structuredClone(issue);
  };
  const published = () => [...issues.values()].filter((i) => i.labels.some((l) => l.name === "approved") && !i.labels.some((l) => l.name === "removed"))
    .map((i) => ({ id: issueMeta(i.body).id, title: issueMeta(i.body).title }));
  const store = {
    put: async (id, name, bytes) => void objects.set(id + "/" + name, bytes), delete: async (id, name) => void objects.delete(id + "/" + name),
    sign: async (id, name) => "https://bucket.test/" + id + "/" + name,
    record: async (id) => JSON.parse(objects.get(id + "/record.json") ?? "null"),
    async *old() { yield* [...objects.keys()].filter((key) => key.endsWith("/record.json")).map((key) => key.split("/")[0]); },
    readUses: async () => null, writeUses: async () => {},
    putFile: async (key, body) => { if (world.putFails) throw Error("bucket"); files.set(key, Buffer.from(body)); },
    getFile: async (key) => files.get(key) ?? null,
    deleteFile: async (key) => void files.delete(key),
  };
  const http = async (url, init) => {
    const { hostname, pathname } = new URL(url);
    calls.push({ url: String(url), init });
    if (hostname === "api.hcaptcha.com") return Response.json({ success: world.captcha });
    if (hostname === "api.resend.com") {
      if (world.mailStatus !== 200) return new Response("no", { status: world.mailStatus });
      mails.push(JSON.parse(init.body));
      return Response.json({ id: "1" });
    }
    if (hostname === "hook.test") { hooks.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    if (pathname === "/api/oauth2/token") return world.tokenStatus === 200 ? Response.json({ access_token: "discord-token" }) : new Response("", { status: world.tokenStatus });
    if (pathname === "/api/users/@me") return Response.json(world.discordUser);
    if (world.indexDown) return new Response("", { status: 500 });
    return Response.json({ version: 1, items: published() });
  };
  const shared = source && { ...source, close: async () => {} };
  const app = createApp({ env: { ...settings, ...env }, store, db: shared, http, api, clock: () => now });
  apps.push(app);
  await app.ready();

  function browser() {
    const jar = new Map();
    const address = "10.0.0." + ++ip;
    async function call(method, url, body, headers = {}) {
      const res = await app.inject({
        method, url,
        headers: {
          "x-real-ip": address, ...(url.startsWith("/api/auth/discord") ? {} : { origin: site }),
          ...(jar.size ? { cookie: [...jar].map((row) => row.join("=")).join("; ") } : {}),
          ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers,
        },
        payload: body === undefined ? undefined : typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body),
      });
      for (const row of [res.headers["set-cookie"] ?? []].flat()) {
        expect(row).toMatch(/^__Host-btb_\w+=[^;]*; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Lax$/);
        const [, name, value] = /^([^=]+)=([^;]*)/.exec(row);
        value ? jar.set(name, value) : jar.delete(name);
      }
      let data;
      try { data = JSON.parse(res.body); } catch {}
      return { status: res.statusCode, body: data, text: res.body, headers: res.headers };
    }
    const code = () => mails.at(-1).text.match(/\n(\d{6})\n/)[1];
    async function email(address, purpose = "login") {
      const start = await call("POST", "/api/auth/email/start", { email: address, purpose, locale: "zh_CN", captcha: "answer" });
      if (start.status !== 200) return start;
      return call("POST", "/api/auth/email/verify", { challenge: start.body.challenge, code: code() });
    }
    async function discord(purpose = "login", { query = {}, page = "community" } = {}) {
      const start = await call("GET", `/api/auth/discord/start?purpose=${purpose}&page=${page}`);
      const to = new URL(start.headers.location);
      if (to.hostname !== "discord.com") return to.href;
      const params = new URLSearchParams({ state: to.searchParams.get("state"), code: "grant", ...query });
      return (await call("GET", "/api/auth/discord/callback?" + params)).headers.location;
    }
    async function post({ title = "Book", author = "Someone", contact, captcha = "answer", origin = site } = {}) {
      const form = new FormData();
      form.set("meta", JSON.stringify({ type: "work", title, description: "Text", author, contact, language: "en_US", hasScripts: false, license: "CC0", requiredAddons: [] }));
      if (captcha) form.set("hcaptchaToken", captcha);
      form.set("mcaddon_pc", new Blob([pack]), "book.mcaddon");
      form.set("screenshot_0", new Blob([Buffer.from("89504e470d0a1a0a", "hex")]), "a.png");
      const request = new Request("https://x.test", { method: "POST", body: form });
      return call("POST", "/api/submissions", Buffer.from(await request.arrayBuffer()), { "content-type": request.headers.get("content-type"), origin });
    }
    return { call, post, email, discord, code, jar, me: async () => (await call("GET", "/api/me")).body.account };
  }
  const mark = (id, ...names) => [...issues.values()].find((i) => issueMeta(i.body).id === id).labels.push(...names.map((name) => ({ name })));
  return { api, issues, releases, objects, mark, app, store, files, mails, hooks, calls, world, browser, pass: (ms) => (now += ms), now: () => now, clock: () => now };
}
const pack = await new JSZip().file("BP/manifest.json", "{}").generateAsync({ type: "nodebuffer" });
const project = (name = "Book", extra = {}) => ({ backupVersion: 4, name, config: { campaigns: [] }, lang: {}, view: { zoom: 1 }, blobs: [], ...extra });

describe("email sign-in", () => {
  it("creates one account, keeps the session in a cookie the page cannot read, and stores only hashes", async () => {
    const s = await service(), b = s.browser();
    expect(await b.me()).toBe(null);
    const done = await b.email("  Player@Example.com ");
    expect(done.body).toEqual({ ok: true, created: true });
    expect(s.mails[0]).toMatchObject({ to: ["player@example.com"], from: settings.EMAIL_FROM });
    expect(s.mails[0].subject).toContain("BTB 验证码");
    expect(await b.me()).toMatchObject({ email: "player@example.com", discord: false, name: null, autoBackup: true, verified: true });
    const stored = JSON.stringify([await db.query("select * from sessions"), await db.query("select * from login_codes")]);
    expect(stored).not.toContain([...b.jar.values()][0]);
    expect(stored).not.toContain('"' + b.code() + '"');

    s.pass(2 * minute);
    const other = s.browser();
    expect((await other.email("player@example.com")).body).toEqual({ ok: true, created: false });
    expect((await other.me()).id).toBe((await b.me()).id);
  });

  it("answers the same for known and unknown addresses", async () => {
    const s = await service(), b = s.browser();
    await b.email("known@example.com");
    s.pass(2 * minute);
    const [known, unknown] = [await s.browser().call("POST", "/api/auth/email/start", { email: "known@example.com", captcha: "a" }),
      await s.browser().call("POST", "/api/auth/email/start", { email: "new@example.com", captcha: "a" })];
    expect([known.status, Object.keys(known.body)]).toEqual([unknown.status, Object.keys(unknown.body)]);
  });

  it("rejects expired, used, replaced and guessed codes", async () => {
    const s = await service(), b = s.browser();
    const start = () => b.call("POST", "/api/auth/email/start", { email: "a@example.com", captcha: "a" });
    const verify = (challenge, code) => b.call("POST", "/api/auth/email/verify", { challenge, code });
    const first = (await start()).body.challenge, firstCode = b.code();
    s.pass(2 * minute);
    const second = (await start()).body.challenge, secondCode = b.code();
    expect((await verify(first, firstCode)).body.error).toBe("code_expired");
    expect((await verify(second, secondCode)).status).toBe(200);
    expect((await verify(second, secondCode)).body.error).toBe("code_expired");

    s.pass(2 * minute);
    const late = (await start()).body.challenge, lateCode = b.code();
    s.pass(10 * minute);
    expect((await verify(late, lateCode)).body.error).toBe("code_expired");

    const guessed = (await start()).body.challenge, right = b.code();
    const wrong = right === "000000" ? "000001" : "000000";
    const tries = await Promise.all(Array.from({ length: 8 }, () => verify(guessed, wrong)));
    expect(tries.filter((r) => r.body.error === "code_wrong")).toHaveLength(4);
    expect((await verify(guessed, right)).body.error).toBe("code_expired");
    expect((await verify("nothing", "123456")).body.error).toBe("code_expired");
    expect((await verify(guessed, 123456)).body.error).toBe("code_wrong");
  });

  it("limits mails per address, per visitor and per day, and tells the owner at 80%", async () => {
    const s = await service();
    const send = (b, email) => b.call("POST", "/api/auth/email/start", { email, captcha: "a" });
    const b = s.browser();
    expect((await send(b, "a@example.com")).status).toBe(200);
    expect((await send(b, "A@example.com")).body.error).toBe("email_wait");
    for (let i = 0; i < 4; i++) { s.pass(2 * minute); expect((await send(b, "a@example.com")).status).toBe(200); }
    s.pass(2 * minute);
    expect((await send(b, "a@example.com")).body.error).toBe("rate_limited");
    for (let i = 0; i < 3; i++) await send(b, i + "@example.com");
    expect((await send(b, "z@example.com")).body.error).toBe("rate_limited");
    expect(s.mails).toHaveLength(8);
    expect(s.hooks).toHaveLength(1);
    expect(JSON.stringify(s.hooks)).not.toContain("example.com");
    for (let i = 0; i < 2; i++) await send(s.browser(), "x" + i + "@example.com");
    expect((await send(s.browser(), "y@example.com")).body.error).toBe("email_daily_limit");
    expect(s.hooks).toHaveLength(1);
    s.pass(day);
    expect((await send(s.browser(), "y@example.com")).status).toBe(200);
  });

  it("needs the captcha and a real address, and lets people retry when the mail service fails", async () => {
    const s = await service(), b = s.browser();
    s.world.captcha = false;
    expect((await b.email("a@example.com")).body.error).toBe("captcha_failed");
    s.world.captcha = true;
    for (const bad of ["", "a", "a@b", "a@b.c\nBcc: x@y.z", "a b@example.com", 5, "a@" + "x".repeat(260) + ".com"])
      expect((await b.call("POST", "/api/auth/email/start", { email: bad, captcha: "a" })).body.error).toBe("invalid_email");
    s.world.mailStatus = 500;
    const c = s.browser();
    expect((await c.email("a@example.com")).body.error).toBe("email_failed");
    s.world.mailStatus = 200;
    expect((await c.email("a@example.com")).status).toBe(200);
  });

  it("has a mail in every site language", () => {
    expect(mailLocales).toHaveLength(8);
    for (const locale of mailLocales) {
      const mail = codeMail(locale, "012345");
      for (const part of Object.values(mail)) expect(part).toContain("012345");
      expect(mail.html).not.toMatch(/href|http/);
    }
  });
});

describe("Discord sign-in", () => {
  it("signs in with PKCE, asks only for identify and keeps no Discord token", async () => {
    const s = await service(), b = s.browser();
    expect(await b.discord()).toBe(site + "/community/?account=new");
    expect(await b.me()).toMatchObject({ name: "Miner Joe", discord: true, email: null });
    const token = s.calls.find((call) => call.url.endsWith("/oauth2/token"));
    expect(token.init.body.get("code_verifier")).toMatch(/^[\w-]{43,128}$/);
    expect(token.init.body.get("redirect_uri")).toBe("https://api.beatthebedrock.com/api/auth/discord/callback");
    const start = await b.call("GET", "/api/auth/discord/start");
    const query = new URL(start.headers.location).searchParams;
    expect([query.get("scope"), query.get("code_challenge_method")]).toEqual(["identify", "S256"]);
    expect(await s.browser().discord("login", { page: "editor" })).toBe(site + "/?account=ok");
    const rows = JSON.stringify(await Promise.all(["accounts", "identities", "sessions"].map((t) => db.query("select * from " + t))));
    expect(rows).not.toContain("discord-token");
  });

  it("refuses a wrong state, a repeated callback, a cancelled grant and foreign return pages", async () => {
    const s = await service(), b = s.browser();
    expect(await b.discord("login", { query: { state: "other" } })).toBe(site + "/community/?account=failed");
    expect(await b.discord("login", { query: { error: "access_denied" } })).toBe(site + "/community/?account=cancelled");
    expect(await b.discord("login", { page: "https://evil.test" })).toBe(site + "/?account=new");
    expect((await b.call("GET", "/api/auth/discord/callback?state=x&code=grant")).headers.location).toBe(site + "/?account=failed");
    s.world.tokenStatus = 400;
    expect(await s.browser().discord()).toBe(site + "/community/?account=failed");
    const c = s.browser();
    const start = await c.call("GET", "/api/auth/discord/start");
    const state = new URL(start.headers.location).searchParams.get("state");
    c.jar.set("__Host-btb_oauth", c.jar.get("__Host-btb_oauth").replace(/^./, (x) => (x === "a" ? "b" : "a")));
    expect((await c.call("GET", "/api/auth/discord/callback?code=grant&state=" + state)).headers.location).toBe(site + "/?account=failed");
  });
});

describe("linking", () => {
  it("adds a second method, keeps the last one and never merges accounts", async () => {
    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    expect((await b.call("DELETE", "/api/me/identities/email")).body.error).toBe("last_method");
    expect(await b.discord("link")).toBe(site + "/community/?account=added");
    expect(await b.me()).toMatchObject({ email: "a@example.com", discord: true });

    const other = s.browser();
    await other.email("b@example.com");
    expect(await other.discord("link")).toBe(site + "/community/?account=taken");
    expect(await other.me()).toMatchObject({ email: "b@example.com", discord: false });

    s.pass(2 * minute);
    s.world.discordUser = { id: "444555666", username: "third" };
    const third = s.browser();
    await third.discord();
    expect((await third.email("a@example.com", "link")).body.error).toBe("identity_taken");
    expect(await third.me()).toMatchObject({ email: null, discord: true });

    const sent = s.mails.length;
    expect((await b.email("c@example.com", "link")).body.error).toBe("already_linked");
    expect(s.mails).toHaveLength(sent);
    const removals = await Promise.all(["email", "discord"].map((type) => b.call("DELETE", "/api/me/identities/" + type)));
    expect(removals.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("asks people to confirm who they are after ten minutes", async () => {
    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    s.pass(11 * minute);
    expect((await b.me()).verified).toBe(false);
    expect((await b.email("z@example.com", "link")).body.error).toBe("verify_again");
    expect(await b.discord("link")).toBe(site + "/community/?account=verify");
    expect((await b.call("DELETE", "/api/me")).body.error).toBe("verify_again");
    expect(await b.discord("confirm")).toBe(site + "/community/?account=other");
    // The address in the request is ignored: the code goes to the account's own address.
    expect((await b.email("attacker@example.com", "confirm")).status).toBe(200);
    expect(s.mails.at(-1).to).toEqual(["a@example.com"]);
    expect((await b.me()).verified).toBe(true);
    expect(await b.discord("link")).toBe(site + "/community/?account=added");
  });

  it("does not let one account use a code that was sent for another", async () => {
    const s = await service(), a = s.browser(), b = s.browser();
    await a.email("a@example.com");
    await b.email("b@example.com");
    const start = await a.call("POST", "/api/auth/email/start", { email: "new@example.com", purpose: "link" });
    expect(start.body.error).toBe("already_linked");
    const c = s.browser();
    await c.discord();
    const linked = await c.call("POST", "/api/auth/email/start", { email: "new@example.com", purpose: "link" });
    expect((await b.call("POST", "/api/auth/email/verify", { challenge: linked.body.challenge, code: b.code() })).body.error).toBe("code_expired");
  });
});

describe("sessions", () => {
  it("renews with use, ends after 30 idle days and signs out one or all devices", async () => {
    const s = await service(), a = s.browser(), b = s.browser();
    await a.email("a@example.com");
    s.pass(2 * minute);
    await b.email("a@example.com");
    s.pass(20 * day);
    expect(await a.me()).toBeTruthy();
    s.pass(20 * day);
    expect(await a.me()).toBeTruthy();
    expect(await b.me()).toBe(null);
    expect(b.jar.size).toBe(0);
    await b.email("a@example.com");
    await a.call("POST", "/api/auth/logout", {});
    expect(await a.me()).toBe(null);
    expect(await b.me()).toBeTruthy();
    s.pass(2 * minute);
    await a.email("a@example.com");
    await a.call("POST", "/api/auth/logout", { all: true });
    expect(await b.me()).toBe(null);
  });

  it("accepts account requests only from the new site, as JSON", async () => {
    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    for (const origin of ["https://zanesu154-rgb.github.io", "https://evil.test"])
      for (const [method, url] of [["GET", "/api/me"], ["DELETE", "/api/me"], ["PUT", "/api/me/backups/p"]]) {
        const res = await b.call(method, url, method === "PUT" ? project() : undefined, { origin });
        expect(res.body.error).toBe("origin_denied");
        expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
      }
    const plain = await s.app.inject({ method: "POST", url: "/api/auth/logout", headers: { "content-type": "application/json" }, payload: "{}" });
    expect(plain.json().error).toBe("origin_denied");
    expect((await b.call("PATCH", "/api/me", '{"bio":"x"}', { "content-type": "text/plain" })).body.error).toBe("invalid_form");
    const ok = await b.call("GET", "/api/me");
    expect(ok.headers).toMatchObject({ "access-control-allow-origin": site, "access-control-allow-credentials": "true", "cache-control": "no-store" });
    // The public routes keep working for the old address, without credentials.
    const old = await s.app.inject({ url: "/api/stats", headers: { origin: "https://zanesu154-rgb.github.io" } });
    expect([old.statusCode, old.headers["access-control-allow-credentials"]]).toEqual([200, undefined]);
  });
});

describe("profile", () => {
  it("checks names", () => {
    expect(displayName("  小明  的 书 ")).toBe("小明 的 书");
    for (const name of ["Ada", "矿工42", "Badminton", "Nguyễn Văn A", "Btbx"]) expect(displayName(name)).toBe(name);
    for (const name of ["a", "x".repeat(25), "BTB", "BTB 2", "btb官方", "Admin", "admin_1", "ＡＤＭＩＮ", "Beat The Bedrock", "站长", "<b>hi", "a\u202Eb", "!!!", 5, null])
      expect(displayName(name)).toBe(null);
    expect(biography("a\r\nb ")).toBe("a\nb");
    expect(biography("x".repeat(201))).toBe(null);
  });

  it("changes the profile and exports only the owner's data", async () => {
    const s = await service(), a = s.browser(), b = s.browser();
    await a.email("a@example.com");
    await b.email("b@example.com");
    expect((await a.call("PATCH", "/api/me", { name: "Ada", bio: "Hi", autoBackup: false })).body.account).toMatchObject({ name: "Ada", bio: "Hi", autoBackup: false });
    expect((await a.call("PATCH", "/api/me", { name: "admin" })).body.error).toBe("invalid_name");
    expect((await a.call("PATCH", "/api/me", { autoBackup: "no" })).body.error).toBe("invalid_form");
    const file = await a.call("GET", "/api/me/export");
    expect(file.body.account.name).toBe("Ada");
    expect(file.text).toContain("a@example.com");
    expect(file.text).not.toContain("b@example.com");
    expect(file.text).not.toMatch(/hash/);
  });

  it("deletes everything at once", async () => {
    const s = await service(), a = s.browser(), b = s.browser();
    for (const [who, mail] of [[a, "a@example.com"], [b, "b@example.com"]]) {
      await who.email(mail);
      await who.call("PUT", "/api/me/backups/p1", project());
    }
    expect((await a.call("DELETE", "/api/me")).body).toEqual({ ok: true });
    expect(await a.me()).toBe(null);
    await vi.waitFor(() => expect([...s.files.keys()].filter((key) => key.startsWith("backups/"))).toHaveLength(1));
    expect(await db.query("select value from identities")).toEqual([{ value: "b@example.com" }]);
    expect(await db.query("select email from login_codes")).toEqual([{ email: "b@example.com" }]);
    s.pass(2 * minute);
    expect((await a.email("a@example.com")).body.created).toBe(true);
  });
});

describe("project backups", () => {
  it("saves changes only, ignores the view and returns the same bytes", async () => {
    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    const text = JSON.stringify(project("任务书"), null, 2);
    const first = await b.call("PUT", "/api/me/backups/p1", text);
    expect(first.body).toMatchObject({ saved: true });
    expect((await b.call("PUT", "/api/me/backups/p1", project("任务书", { view: { zoom: 2 } }))).body).toEqual({ saved: false });
    s.pass(minute);
    expect((await b.call("PUT", "/api/me/backups/p1", project("Two"))).body.saved).toBe(true);
    const list = (await b.call("GET", "/api/me/backups")).body;
    expect(list.projects).toHaveLength(1);
    expect(list.projects[0]).toMatchObject({ project: "p1", name: "Two" });
    expect(list.projects[0].versions).toHaveLength(2);
    const back = await b.call("GET", "/api/me/backups/p1/" + first.body.id);
    expect(back.text).toBe(text);
    expect((await b.call("DELETE", "/api/me/backups/p1/" + first.body.id)).status).toBe(200);
    expect((await b.call("GET", "/api/me/backups/p1/" + first.body.id)).status).toBe(404);
  });

  it("keeps the newest five and one for each of seven days", async () => {
    const now = 100 * day + 12 * 3600000;
    const rows = Array.from({ length: 60 }, (_, i) => ({ id: i, created_at: now - i * 6 * 3600000 }));
    const gone = new Set(surplus(rows, now).map((row) => row.id));
    const kept = rows.filter((row) => !gone.has(row.id));
    expect(kept.slice(0, 5).map((row) => row.id)).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(kept.map((row) => Math.floor(row.created_at / day))).size).toBe(7);
    expect(kept).toHaveLength(10);

    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    for (let i = 0; i < 8; i++) { s.pass(minute); await b.call("PUT", "/api/me/backups/p1", project("v" + i)); }
    expect((await b.call("GET", "/api/me/backups")).body.projects[0].versions).toHaveLength(5);
    await upkeep({ db, store: s.store, clock: () => s.now() + 2 * 3600000 });
    expect([...s.files.keys()].filter((key) => key.startsWith("backups/"))).toHaveLength(5);
  });

  it("never shows or changes another account's backups", async () => {
    const s = await service(), a = s.browser(), b = s.browser();
    await a.email("a@example.com");
    await b.email("b@example.com");
    const { id } = (await a.call("PUT", "/api/me/backups/p1", project())).body;
    expect((await b.call("GET", "/api/me/backups")).body.projects).toEqual([]);
    expect((await b.call("GET", "/api/me/backups/p1/" + id)).status).toBe(404);
    expect((await b.call("DELETE", "/api/me/backups/p1/" + id)).status).toBe(404);
    await b.call("DELETE", "/api/me/backups/p1?now=1");
    expect((await a.call("GET", "/api/me/backups/p1/" + id)).status).toBe(200);
    expect((await s.browser().call("GET", "/api/me/backups")).body.error).toBe("signed_out");
  });

  it("refuses big files, a full account and files that are not projects, and leaves nothing behind", async () => {
    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    expect((await b.call("PUT", "/api/me/backups/p1", JSON.stringify(project("x", { pad: "x".repeat(10 * 1024 ** 2) })))).body.error).toBe("too_large");
    for (const bad of ["nope", "[]", "null", '{"name":"x"}']) expect((await b.call("PUT", "/api/me/backups/p1", bad)).body.error).toBe("invalid_backup");
    expect((await b.call("PUT", "/api/me/backups/a%2Fb", project())).body.error).toBe("invalid_form");
    const { id } = await b.me();
    await db.query("insert into project_backups (id, account, project, name, size, hash, created_at) values ('big', $1, 'old', 'Old', $2, 'h', 1)", [id, 200 * 1024 ** 2]);
    expect((await b.call("PUT", "/api/me/backups/p1", project())).body.error).toBe("storage_full");
    expect((await b.call("GET", "/api/me/backups")).body.projects.map((p) => p.project)).toEqual(["old"]);
    await db.query("delete from project_backups");
    s.world.putFails = true;
    expect((await b.call("PUT", "/api/me/backups/p1", project())).body.error).toBe("upstream_failed");
    s.world.putFails = false;
    await upkeep({ db, store: s.store, clock: () => s.now() + 2 * 3600000 });
    expect([...s.files.keys()].filter((key) => key.startsWith("backups/"))).toEqual([]);
    expect(await db.query("select * from dead_files, submissions, claims, favorites")).toEqual([]);
  });

  it("keeps the backups of a deleted project for 30 days, and longer once it is saved again", async () => {
    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    for (const id of ["gone", "back"]) await b.call("PUT", "/api/me/backups/" + id, project());
    for (const id of ["gone", "back"]) await b.call("DELETE", "/api/me/backups/" + id);
    expect((await b.call("GET", "/api/me/backups")).body.projects[0].deleteAfter).toBe(s.now() + 30 * day);
    await b.call("PUT", "/api/me/backups/back", project());
    s.pass(29 * day);
    await b.me();
    await upkeep({ db, store: s.store, clock: s.clock });
    expect((await b.call("GET", "/api/me/backups")).body.projects).toHaveLength(2);
    s.pass(2 * day);
    await upkeep({ db, store: s.store, clock: s.clock });
    expect((await b.call("GET", "/api/me/backups")).body.projects.map((p) => p.project)).toEqual(["back"]);
    expect([...s.files.keys()].filter((key) => key.startsWith("backups/"))).toHaveLength(1);
  });
});

describe("posts", () => {
  const named = async (s, email, name) => {
    const b = s.browser();
    await b.email(email);
    if (name) await b.call("PATCH", "/api/me", { name });
    return b;
  };
  const mine = async (b) => (await b.call("GET", "/api/me/submissions")).body.submissions;

  it("belong to the account, carry its name and need no captcha", async () => {
    const s = await service();
    const a = await named(s, "a@example.com");
    expect((await a.post()).body.error).toBe("name_required");
    await a.call("PATCH", "/api/me", { name: "Ada" });
    s.world.captcha = false;
    const { status, body, headers } = await a.post({ author: "Someone Else", captcha: "" });
    expect([status, headers["access-control-allow-credentials"]]).toEqual([201, "true"]);
    expect(issueMeta(s.issues.get(1).body).author).toBe("Ada");
    expect(JSON.stringify([...s.issues.values()])).not.toContain((await a.me()).id);
    expect(await mine(a)).toMatchObject([{ id: body.id, title: "Book", status: "pending" }]);
    expect((await s.browser().post()).body.error).toBe("captcha_failed");
    // The old address can post, but never for an account.
    s.world.captcha = true;
    expect((await a.post({ origin: "https://zanesu154-rgb.github.io" })).status).toBe(201);
    expect(await mine(a)).toHaveLength(1);
  });

  it("fail instead of becoming anonymous when the database is down", async () => {
    const down = database({ query: async () => { throw Object.assign(Error("x"), { code: "ECONNREFUSED" }); } });
    const s = await service({ database: down }), b = s.browser();
    expect((await b.post()).status).toBe(201);
    b.jar.set("__Host-btb_session", "x");
    expect((await b.post()).body.error).toBe("accounts_unavailable");
    expect(s.issues.size).toBe(1);
  });

  it("can be withdrawn by their owner only, which deletes the files at once", async () => {
    const s = await service();
    const a = await named(s, "a@example.com", "Ada"), b = await named(s, "b@example.com", "Bob");
    const { id } = (await a.post({ contact: "a@example.com" })).body;
    expect((await b.call("POST", `/api/me/submissions/${id}/withdraw`, {})).status).toBe(404);
    expect(await mine(b)).toEqual([]);
    s.world.githubDown = true;
    expect((await a.call("POST", `/api/me/submissions/${id}/withdraw`, {})).body.error).toBe("upstream_failed");
    expect(s.objects.size).toBe(3);
    s.world.githubDown = false;
    expect((await a.call("POST", `/api/me/submissions/${id}/withdraw`, {})).body).toEqual({ status: "removed" });
    expect([...s.objects.keys()]).toEqual([id + "/record.json"]);
    expect(s.objects.get(id + "/record.json")).toBe('{"issueNumber":1,"files":[]}');
    expect((await mine(a))[0].status).toBe("removed");
  });

  it("are found again through the verified contact address", async () => {
    const s = await service();
    const { id } = (await s.browser().post({ contact: "Ada@Example.com" })).body;
    expect(JSON.stringify(await db.query("select * from submissions"))).not.toMatch(/example/i);
    expect(await mine(await named(s, "b@example.com"))).toEqual([]);
    const a = await named(s, "ada@example.com");
    expect((await mine(a)).map((row) => row.id)).toEqual([id]);
    // Linking the address works too, and an owned post is never taken.
    const second = (await s.browser().post({ contact: "c@example.com" })).body.id;
    const c = s.browser();
    await c.discord();
    await c.email("c@example.com", "link");
    expect((await mine(c)).map((row) => row.id)).toEqual([second]);
  });

  it("can be claimed by hand, without showing an address", async () => {
    const s = await service();
    const { id } = (await s.browser().post()).body;
    const a = await named(s, "a@example.com", "Ada"), b = await named(s, "b@example.com", "Bob");
    s.hooks.length = 0;
    expect((await a.call("POST", "/api/me/claims", { id: "f".repeat(32) })).status).toBe(404);
    for (let i = 0; i < 2; i++) expect((await a.call("POST", "/api/me/claims", { id, note: "It is <@1> mine" })).body).toEqual({ ok: true });
    expect(s.hooks).toHaveLength(1);
    const text = JSON.stringify(s.hooks);
    expect(text).toContain((await a.me()).id);
    expect(text).not.toMatch(/example\.com|[^\\]<@/);
    expect((await a.call("GET", "/api/me/submissions")).body).toEqual({ submissions: [], claims: [id] });
    await admin(db, s.store, s.api, ["claim", id, (await a.me()).id]);
    expect((await a.call("GET", "/api/me/submissions")).body).toMatchObject({ submissions: [{ id, title: "Book" }], claims: [] });
    expect((await b.call("POST", "/api/me/claims", { id })).body.error).toBe("claim_taken");
    await admin(db, s.store, s.api, ["unclaim", id]);
    expect(await mine(a)).toEqual([]);
    for (let i = 0; i < 2; i++) await b.call("POST", "/api/me/claims", { id: (await s.browser().post()).body.id });
    const more = [];
    for (let i = 0; i < 2; i++) more.push((await b.call("POST", "/api/me/claims", { id: (await s.browser().post()).body.id })).body.error);
    expect(more).toEqual([undefined, "rate_limited"]);
  });

  it("show their author only once published", async () => {
    const s = await service(), a = await named(s, "a@example.com", "Ada"), visitor = s.browser();
    const { id } = (await a.post()).body;
    const waiting = (await a.post({ title: "Second" })).body.id;
    const account = (await a.me()).id;
    const authors = async () => (await visitor.call("GET", "/api/authors")).body;
    expect(await authors()).toEqual({ items: {}, names: {} });
    expect((await visitor.call("GET", "/api/users/" + account)).status).toBe(404);
    s.mark(id, "approved");
    s.pass(2 * minute);
    await a.call("PATCH", "/api/me", { name: "Ada L", bio: "Hi" });
    expect(await authors()).toEqual({ items: { [id]: account }, names: { [account]: "Ada L" } });
    const page = await visitor.call("GET", "/api/users/" + account);
    expect(page.body).toEqual({ id: account, name: "Ada L", bio: "Hi", items: [id] });
    expect(page.text).not.toContain(waiting);
    await admin(db, s.store, s.api, ["disable", account]);
    expect(await authors()).toEqual({ items: {}, names: {} });
  });

  it("are settled before the account is deleted", async () => {
    for (const choice of ["keep", "remove"]) {
      await db.query("truncate accounts, identities, sessions, login_codes, project_backups, dead_files, submissions, claims, favorites");
      const s = await service(), a = await named(s, "a@example.com", "Ada");
      const [live, waiting] = [(await a.post({ contact: "a@example.com" })).body.id, (await a.post({ title: "Two", contact: "a@example.com" })).body.id];
      s.mark(live, "approved");
      expect((await a.call("DELETE", "/api/me", {})).body.error).toBe("choose_submissions");
      s.world.githubDown = true;
      expect((await a.call("DELETE", "/api/me", { submissions: choice })).body.error).toBe("upstream_failed");
      s.world.githubDown = false;
      expect((await a.me()).name).toBe("Ada");
      expect((await a.call("DELETE", "/api/me", { submissions: choice })).body).toEqual({ ok: true });
      const [one, two] = [...s.issues.values()];
      for (const issue of [one, two]) {
        expect(issue.body).not.toContain("Ada");
        expect(issueMeta(issue.body)).toMatchObject({ author: "Anonymous", description: "Text" });
      }
      const labels = [one, two].map((issue) => issue.labels.map((l) => l.name).slice(2));
      expect(labels).toEqual(choice === "keep" ? [["approved", "refresh"], []] : [["approved", "removed"], ["removed"]]);
      expect(s.objects.has(waiting + "/mcaddon_pc.mcaddon")).toBe(choice === "keep");
      expect([...s.objects.entries()].filter(([key]) => key.endsWith("record.json")).map((row) => row[1]).join()).not.toMatch(/Ada|example/);
      s.pass(2 * minute);
      await a.email("a@example.com");
      expect(await mine(a)).toEqual([]);
    }
  });

  it("lose their files after 30 days once GitHub has them, and at once with the owner's command", async () => {
    const s = await service(), ids = [];
    for (const title of ["pending", "live", "stuck", "refused"]) ids.push((await s.browser().post({ title, contact: "a@example.com" })).body.id);
    s.mark(ids[1], "approved"); s.mark(ids[2], "approved"); s.mark(ids[3], "rejected");
    s.releases.add(ids[1]);
    const left = () => ids.map((id) => [...s.objects.keys()].filter((key) => key.startsWith(id)).length);
    expect(await admin(db, s.store, s.api, ["clean"])).toBe("Posts cleaned: 1");
    expect(left()).toEqual([3, 3, 3, 1]);
    expect(await cleanup(s.store, s.api)).toBe(1);
    expect(left()).toEqual([3, 1, 3, 1]);
    expect(s.objects.get(ids[1] + "/record.json")).toContain("a@example.com");
    expect(s.objects.get(ids[3] + "/record.json")).not.toContain("a@example.com");
  });
});

describe("favorites", () => {
  it("hold up to 500 published items and stay when one is removed", async () => {
    const s = await service(), a = s.browser();
    await a.email("a@example.com");
    const { id } = (await s.browser().post()).body;
    expect((await a.call("PUT", "/api/me/favorites/" + id)).status).toBe(404);
    s.mark(id, "approved");
    s.pass(2 * minute);
    for (let i = 0; i < 2; i++) expect((await a.call("PUT", "/api/me/favorites/" + id)).body).toEqual({ ok: true });
    s.mark(id, "removed");
    s.pass(2 * minute);
    expect((await a.call("GET", "/api/me/favorites")).body.favorites).toMatchObject([{ id, title: "Book" }]);
    await a.call("DELETE", "/api/me/favorites/" + id);
    const account = (await a.me()).id;
    await db.query("insert into favorites select $1, 'x' || n, 't', n from generate_series(1, 500) n", [account]);
    const next = (await s.browser().post()).body.id;
    s.mark(next, "approved");
    s.pass(2 * minute);
    expect((await a.call("PUT", "/api/me/favorites/" + next)).body.error).toBe("favorites_full");
    expect((await a.call("GET", "/api/me/favorites")).body.favorites).toHaveLength(500);
  });
});

describe("running the service", () => {
  it("copies the tables every day, keeps seven copies and restores into an empty database only", async () => {
    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    await b.call("PUT", "/api/me/backups/p1", project());
    const { id } = await b.me();
    for (let i = 0; i < 10; i++) { await upkeep({ db, store: s.store, clock: s.clock }); s.pass(day); }
    const copies = [...s.files.keys()].filter((key) => key.startsWith("database/")).sort();
    expect(copies).toHaveLength(7);
    expect(s.files.get(copies[0]).toString()).not.toMatch(/sessions|login_codes/);
    await expect(restore({ db, store: s.store }, "2026-12-30")).rejects.toThrow();
    await db.query("truncate accounts, identities, sessions, login_codes, project_backups, dead_files, submissions, claims, favorites");
    expect(await restore({ db, store: s.store }, "2026-12-30")).toBe(1);
    expect((await b.email("a@example.com")).body.created).toBe(false);
    expect((await b.me()).id).toBe(id);
    expect((await b.call("GET", "/api/me/backups")).body.projects).toHaveLength(1);
  });

  it("disables an account from the console", async () => {
    const s = await service(), b = s.browser();
    await b.email("a@example.com");
    await b.call("PATCH", "/api/me", { name: "Ada" });
    const [found] = await admin(db, s.store, null, ["find", "A@example.com"]);
    expect(found).toMatchObject({ name: "Ada", methods: "email", disabled: false });
    await admin(db, s.store, null, ["disable", found.id]);
    expect(await b.me()).toBe(null);
    s.pass(2 * minute);
    expect((await b.email("a@example.com")).body.error).toBe("account_disabled");
    await admin(db, s.store, null, ["enable", found.id]);
    s.pass(2 * minute);
    expect((await b.email("a@example.com")).status).toBe(200);
    await expect(admin(db, s.store, null, ["disable", "nobody"])).rejects.toThrow();
  });

  it("keeps the public routes when the database is down or not set", async () => {
    const down = { query: async () => { throw Object.assign(Error("secret a@example.com"), { code: "ECONNREFUSED" }); }, tx: async () => { throw Error("x"); } };
    const broken = database({ query: down.query, connect: down.query });
    for (const source of [broken, undefined]) {
      const s = await service(source ? { database: source } : { database: null });
      const b = s.browser();
      b.jar.set("__Host-btb_session", "x");
      expect((await b.call("GET", "/api/health")).body).toEqual({ ok: true });
      expect((await b.call("GET", "/api/stats")).status).toBe(200);
      expect((await b.call("GET", "/api/me")).body.error).toBe("accounts_unavailable");
      expect(await b.discord()).toBe(site + "/community/?account=unavailable");
    }
  });

  it("offers only the methods that are set up", async () => {
    const s = await service({ env: { RESEND_API_KEY: "" } }), b = s.browser();
    expect((await b.call("GET", "/api/me")).body).toEqual({ methods: { email: false, discord: true }, account: null });
    expect((await b.email("a@example.com")).body.error).toBe("email_unavailable");
    const short = await service({ env: { AUTH_SECRET: "short" } });
    expect((await short.browser().call("GET", "/api/me")).body.error).toBe("accounts_unavailable");
  });

  it("writes no address, code or token to the log", () => {
    expect(logs.join("\n")).not.toMatch(/@example|secret|\b\d{6}\b/);
  });
});
