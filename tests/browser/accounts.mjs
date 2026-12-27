import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// docs/spec/accounts.md. The page talks to the real service code with an in-memory database.
if (!existsSync("services/community/node_modules/@electric-sql/pglite")) {
  if (process.env.CI) throw Error("Run npm ci in services/community first");
  console.log("skipped: services/community is not installed");
  process.exit(0);
}
const { register } = await import("tsx/esm/api");
register();
const { createApp } = await import("../../services/community/app.mjs");
const { database } = await import("../../services/community/accounts/db.mjs");
const { PGlite } = await import("../../services/community/node_modules/@electric-sql/pglite/dist/index.js");

const { base } = await resolveConfig({}, "build");
const site = await preview({ base, preview: { host: "localhost", port: 0 } });
const origin = "http://localhost:" + site.httpServer.address().port;
const mails = [], files = new Map();
let later = 0, down = false;
const db = database(new PGlite());
const env = {
  NODE_ENV: "test", BTB_Community: "x", HCAPTCHA_SECRET: "x", AUTH_SECRET: "k".repeat(32), RESEND_API_KEY: "x", EMAIL_FROM: "x",
  DISCORD_WEBHOOK_URL: "https://hook.test/", DISCORD_CLIENT_ID: "1", DISCORD_CLIENT_SECRET: "x", SITE_ORIGIN: origin, ALLOWED_ORIGINS: origin,
};
const issues = [], objects = new Map(), claims = [];
const has = (issue, name) => issue.labels.some(label => label.name === name);
const metaOf = issue => JSON.parse(issue.body.match(/^```json\n(.*?)\n```$/m)[1]);
const index = () => ({ version: 1, items: issues.filter(issue => has(issue, "approved") && !has(issue, "removed")).map(issue => {
  const { issueNumber, ...meta } = metaOf(issue);
  return { ...meta, screenshots: [], downloads: { pc: "https://github.test/a.mcaddon" }, stats: { downloads: 3, uses: 0 }, approvedAt: "2026-12-26T00:00:00Z" };
}) });
const service = createApp({
  env, db, clock: () => Date.now() + later, api: async (path, method, data) => {
    if (path === "issues") return issues[issues.push({ ...data, number: issues.length + 1, state: "open", html_url: "https://github.test/1", labels: data.labels.map(name => ({ name })) }) - 1];
    const issue = issues[path.match(/^issues\/(\d+)/)[1] - 1];
    if (path.endsWith("/labels")) issue.labels.push(...data.labels.map(name => ({ name })));
    else if (method === "PATCH") Object.assign(issue, data);
    return issue;
  },
  store: {
    put: async (id, name, bytes) => void objects.set(id + "/" + name, bytes), delete: async (id, name) => void objects.delete(id + "/" + name),
    sign: async () => "https://bucket.test/x", record: async id => JSON.parse(objects.get(id + "/record.json") ?? "null"),
    readUses: async () => null, writeUses: async () => {}, getFile: async key => files.get(key) ?? null,
    putFile: async (key, body) => void files.set(key, Buffer.from(body)), deleteFile: async key => void files.delete(key),
  },
  http: async (url, init) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === "api.hcaptcha.com") return Response.json({ success: true });
    if (hostname === "api.resend.com") { mails.push(JSON.parse(init.body)); return Response.json({}); }
    if (pathname.endsWith("/token")) return Response.json({ access_token: "t" });
    if (pathname.endsWith("/@me")) return Response.json({ id: "123456789", username: "joe" });
    if (hostname === "hook.test") { claims.push(init.body); return new Response(null, { status: 204 }); }
    return Response.json(index());
  },
});
await service.listen({ host: "localhost", port: 0 });
const api = "http://localhost:" + service.server.address().port;
const code = () => mails.at(-1).text.match(/\n(\d{6})\n/)[1];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = async (page, name) => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/${name}.png` }); };
async function device({ viewport = { width: 1200, height: 800 }, delay = 400, accounts = api } = {}) {
  const context = await browser.newContext({ locale: "zh-CN", viewport, acceptDownloads: true });
  context.setDefaultTimeout(15000);
  await skipStartupDialogs(context);
  await context.addInitScript(([accounts, delay]) => { window.__btbAccounts = accounts; if (accounts) window.__btbCommunity = accounts; window.__btbBackupDelay = delay; }, [accounts, delay]);
  await context.route("https://js.hcaptcha.com/**", route => route.fulfill({ contentType: "text/javascript",
    body: `window.hcaptcha = { render(el, options) { el.innerHTML = '<button type="button" id="robot">robot</button>'; el.firstChild.onclick = () => options.callback("yes"); return "1"; }, remove() {} };` }));
  await context.route(url => url.href.startsWith(api), async route => {
    if (down) return route.abort();
    if (!route.request().url().includes("/api/auth/discord/")) return route.continue();
    // Later hops of a redirect cannot be caught, so each hop becomes a page of its own.
    // Discord agrees at once. The new address sits at the root of its domain, this build in a folder.
    const response = await route.fetch({ maxRedirects: 0 });
    let next = new URL(response.headers().location);
    if (next.hostname === "discord.com") next = api + "/api/auth/discord/callback?" + new URLSearchParams({ state: next.searchParams.get("state"), code: "c" });
    else next = origin + base + next.pathname.slice(1) + next.search;
    const cookies = response.headersArray().filter(row => row.name.toLowerCase() === "set-cookie").map(row => row.value).join("\n");
    return route.fulfill({ status: 200, contentType: "text/html", headers: cookies ? { "set-cookie": cookies } : {}, body: `<script>location.replace(${JSON.stringify(String(next))})</script>` });
  });
  await context.route("**/BTB-Community/community/index.json", route => route.fulfill({ json: index() }));
  await context.route("https://fonts.googleapis.com/**", route => route.abort());
  const calls = [];
  const page = await context.newPage();
  page.on("request", request => { if (request.url().startsWith(api)) calls.push(request.method() + " " + new URL(request.url()).pathname); });
  const problems = [];
  page.on("pageerror", error => problems.push(error.message));
  await page.goto(origin + base);
  await page.locator(".topbar").waitFor();
  const menu = async name => {
    await page.locator('[data-tour="file-toggle"]').click();
    await page.locator(".main-drawer").getByRole("button", { name }).click();
  };
  const dialog = page.locator("dialog.modal-root");
  const rename = async name => {
    await page.locator('[data-tour="file-toggle"]').click();
    await page.locator(".project-list-row").first().getByRole("button").last().click();
    await page.getByRole("menuitem", { name: "重命名" }).or(page.locator(".editor-context-menu").getByText("重命名", { exact: true })).first().click();
    await dialog.locator("input").fill(name);
    await dialog.getByRole("button", { name: "确认" }).click();
    await dialog.waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
  };
  const signIn = async email => {
    await menu(/登录并备份到云端/);
    await dialog.getByLabel("邮箱").fill(email);
    await page.locator("#robot").click();
    await dialog.getByRole("button", { name: "发送验证码" }).click();
    await dialog.getByLabel("6 位验证码").waitFor();
    await dialog.getByLabel("6 位验证码").fill(code());
    await dialog.getByRole("button", { name: "立即备份" }).waitFor();
  };
  return { context, page, calls, problems, menu, dialog, rename, signIn };
}
const until = async (check, what) => {
  for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise(done => setTimeout(done, 100)); }
  assert.fail(what);
};
const stored = () => db.query("select name, project, delete_after from project_backups order by created_at");

try {
  {
    // The old address is built without the service: nothing is offered.
    const { context, page, calls } = await device({ accounts: "" });
    await page.locator('[data-tour="file-toggle"]').click();
    assert.equal(await page.getByRole("button", { name: /云端/ }).count(), 0);
    assert.deepEqual(calls, []);
    await context.close();
  }
  const pc = await device();
  assert.deepEqual(pc.calls, [], "People who never signed in cause no request");
  await pc.menu(/登录并备份到云端/);
  await pc.dialog.getByRole("button", { name: "用 Discord 登录" }).waitFor();
  await shot(pc.page, "account-sign-in");
  await pc.dialog.getByLabel("邮箱").fill("a@example.com");
  await pc.page.locator("#robot").click();
  await pc.dialog.getByRole("button", { name: "发送验证码" }).click();
  const input = pc.dialog.getByLabel("6 位验证码");
  await input.waitFor();
  await shot(pc.page, "account-code");
  await input.fill(code() === "111111" ? "222222" : "111111");
  await pc.dialog.getByText("验证码不对").waitFor();
  await input.fill(code());
  await pc.dialog.getByText("云端还没有项目").waitFor();
  // The untouched sample is not sent.
  await new Promise(done => setTimeout(done, 1200));
  assert.deepEqual(await stored(), []);
  await pc.dialog.getByRole("button", { name: "关闭" }).click();

  // One backup after editing stops, none when nothing changed.
  await pc.rename("我的任务书");
  await until(async () => (await stored()).length === 1, "The renamed project was not backed up");
  assert.equal((await stored())[0].name, "我的任务书");
  await pc.page.reload();
  await pc.page.locator(".topbar").waitFor();
  await until(() => pc.calls.filter(call => call === "GET /api/me").length >= 2, "The session was not read again");
  await new Promise(done => setTimeout(done, 1200));
  assert.equal(pc.calls.filter(call => call.startsWith("PUT")).length, 1);

  // Offline edits are sent once the service answers again.
  down = true;
  await pc.rename("离线修改");
  await pc.page.locator('[data-tour="file-toggle"]').click();
  await pc.page.locator(".main-drawer").getByText("备份没有完成").waitFor();
  await pc.page.keyboard.press("Escape");
  down = false;
  await until(async () => (await stored()).length === 2, "The offline edit was not sent later");
  await pc.menu(/云备份/);
  await pc.dialog.locator("summary").click();
  assert.equal(await pc.dialog.getByRole("button", { name: "恢复" }).count(), 2);
  await shot(pc.page, "account-backups");
  await pc.dialog.getByRole("button", { name: "关闭" }).click();

  // Another device, a phone: restore makes a new project with the same content.
  later = 2 * 60000;
  const phone = await device({ viewport: { width: 390, height: 800 } });
  await phone.signIn("a@example.com");
  await phone.dialog.getByText("离线修改").first().waitFor();
  await phone.dialog.locator("summary").click();
  await shot(phone.page, "account-backups-phone");
  assert.ok(await phone.dialog.evaluate(el => el.querySelector(".modal-body").scrollWidth <= el.querySelector(".modal-body").clientWidth), "The dialog is wider than the phone");
  await phone.dialog.getByRole("button", { name: "恢复" }).first().click();
  await phone.dialog.waitFor({ state: "detached" });
  const config = page => page.evaluate(() => new Promise(resolve => {
    const open = indexedDB.open("tzgq");
    open.onsuccess = () => { const all = open.result.transaction("projects").objectStore("projects").getAll(); all.onsuccess = () => { open.result.close(); resolve(all.result.map(({ name, config }) => ({ name, config }))); }; };
  }));
  const original = (await config(pc.page)).find(row => row.name === "离线修改");
  assert.deepEqual((await config(phone.page)).find(row => row.name === "离线修改"), original);
  assert.equal((await config(phone.page)).length, 2);
  await new Promise(done => setTimeout(done, 1200));
  assert.equal((await stored()).length, 2, "A fresh restore is not a new backup");

  // Deleting the project keeps the copies for 30 days.
  await pc.page.locator('[data-tour="file-toggle"]').click();
  await pc.page.locator(".project-list-row").first().getByRole("button").last().click();
  await pc.page.locator(".editor-context-menu").getByText("删除", { exact: true }).click();
  await pc.dialog.getByRole("button", { name: "删除" }).click();
  await pc.dialog.waitFor({ state: "detached" });
  await until(async () => (await stored()).every(row => row.delete_after), "The deletion was not reported");
  if (await pc.page.locator(".main-menu[open]").count()) await pc.page.keyboard.press("Escape");

  // Linking Discord leaves the page and comes back to the account view.
  await phone.menu(/账号/);
  await phone.dialog.getByRole("button", { name: "绑定" }).click();
  await phone.page.waitForLoadState();
  await phone.dialog.getByText("已绑定，两种方式").waitFor();
  assert.ok(!phone.page.url().includes("account="));
  await phone.dialog.getByLabel("显示名称").fill("admin");
  await phone.dialog.getByRole("button", { name: "保存" }).first().click();
  await phone.dialog.getByText("不能像站长").waitFor();
  await phone.dialog.getByLabel("显示名称").fill("小明");
  await phone.dialog.getByRole("button", { name: "保存" }).first().click();
  await phone.dialog.getByText("已保存").waitFor();
  await shot(phone.page, "account-profile-phone");

  // Ten minutes later, deleting the account asks who it is first.
  later += 11 * 60000;
  await phone.dialog.getByRole("button", { name: "注销账号" }).click();
  await phone.dialog.getByRole("button", { name: "给我的邮箱发验证码" }).click();
  await phone.dialog.getByLabel("6 位验证码").waitFor();
  await phone.dialog.getByLabel("6 位验证码").fill(code());
  await phone.dialog.getByText("已确认").waitFor();
  await phone.dialog.getByRole("button", { name: "注销账号" }).click();
  await phone.dialog.getByRole("button", { name: "确认注销" }).click();
  await phone.dialog.waitFor({ state: "detached" });
  assert.deepEqual(await stored(), []);
  await until(() => ![...files.keys()].some(key => key.startsWith("backups/")), "Files were left behind");
  // The projects in the browser stay.
  assert.equal((await config(phone.page)).length, 2);
  await pc.menu(/云备份/);
  await pc.dialog.getByRole("button", { name: "用 Discord 登录" }).waitFor();

  // The first sign-in with Discord.
  await pc.dialog.getByRole("button", { name: "用 Discord 登录" }).click();
  await pc.dialog.getByText("已登录").waitFor();
  assert.deepEqual([...pc.problems, ...phone.problems], []);

  // Posts, favorites and author pages. docs/spec/accounts.md §13
  issues.length = 0;
  const png = { name: "a.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
  const post = async (title, signedIn) => {
    const { page, dialog } = pc;
    await page.goto(origin + base + "?community=submit");
    if (signedIn) await dialog.getByText("以「joe」投稿").waitFor();
    else await dialog.getByRole("button", { name: "登录" }).waitFor();
    await dialog.getByRole("button", { name: "下一步" }).click();
    await dialog.locator('input[type="file"]').setInputFiles(png);
    await dialog.getByRole("button", { name: "下一步" }).click();
    await dialog.getByLabel("标题").fill(title);
    await dialog.getByRole("textbox", { name: "说明" }).fill("Text");
    const credit = dialog.getByRole("textbox", { name: "署名" });
    if (signedIn) { assert.equal(await credit.inputValue(), "joe"); assert.equal(await credit.isEditable(), false); } else await credit.fill("Someone");
    await dialog.getByLabel(/我拥有这些内容/).check();
    await dialog.getByRole("button", { name: "下一步" }).click();
    await dialog.getByRole("button", { name: "投稿到社区" }).waitFor();
    if (signedIn) assert.equal(await page.locator("#robot").count(), 0);
    else await page.locator("#robot").click();
    await dialog.getByRole("button", { name: "投稿到社区" }).click();
    await dialog.getByText("已提交").waitFor();
  };
  await post("第一本", true);
  await post("第二本", true);
  issues[0].labels.push({ name: "approved" });
  later += 2 * 60000;
  const community = pc.page;
  await community.goto(origin + base + "community/#/works");
  await community.locator(".card").getByRole("link", { name: "joe" }).click();
  await community.getByRole("heading", { name: "joe" }).waitFor();
  assert.equal(await community.locator(".card").count(), 1);

  // A visitor picks a favorite, signs in with Discord, and finds it saved on the page where it started.
  const fan = await device({ viewport: { width: 390, height: 800 } });
  await fan.page.goto(origin + base + "community/#/works");
  await fan.page.locator(".card h2 a").click();
  await fan.page.getByRole("button", { name: "收藏" }).click();
  await fan.page.getByRole("heading", { name: "登录" }).waitFor();
  await shot(fan.page, "community-sign-in");
  await fan.page.getByLabel("邮箱").fill("fan@example.com");
  await fan.page.locator("#robot").click();
  await fan.page.getByRole("button", { name: "发送验证码" }).click();
  await fan.page.getByLabel("6 位验证码").waitFor();
  await fan.page.getByLabel("6 位验证码").fill(code());
  await fan.page.getByRole("button", { name: "取消收藏" }).waitFor();
  assert.match(fan.page.url(), /#\/item\/\w+$/);
  await shot(fan.page, "community-works");
  await fan.page.locator(".menu").click();
  await fan.page.locator(".me summary").click();
  await shot(fan.page, "community-menu");
  await fan.page.locator(".me").getByRole("link", { name: "我的收藏" }).click();
  await fan.page.locator(".card").getByText("第一本").waitFor();

  // The author takes one down and withdraws the other.
  await community.goto(origin + base + "community/#/mine");
  await community.reload();
  const row = title => community.locator(".posts article", { hasText: title });
  await row("第一本").getByText("下载 3 次").waitFor();
  await shot(community, "community-mine");
  await row("第二本").getByRole("button", { name: "撤回" }).click();
  await row("第二本").getByRole("button", { name: "撤回" }).click();
  await row("第二本").getByText("已下架").waitFor();
  await row("第一本").getByRole("button", { name: "下架" }).click();
  await row("第一本").getByText("不能恢复").waitFor();
  await row("第一本").getByRole("button", { name: "下架" }).click();
  await row("第一本").getByText("已下架").waitFor();
  assert.ok(issues.every(issue => has(issue, "removed")));
  assert.ok([...objects.keys()].every(key => key.endsWith("record.json")));
  await fan.page.reload();
  await fan.page.locator(".posts article", { hasText: "第一本" }).getByText("已下架").waitFor();

  // An anonymous post from this browser can be claimed.
  await community.locator(".me summary").click();
  await community.locator(".me").getByRole("button", { name: "退出登录" }).click();
  await community.locator(".top").getByRole("link", { name: "登录" }).waitFor();
  await post("匿名的", false);
  await community.goto(origin + base + "community/#/account");
  await community.getByRole("button", { name: "用 Discord 登录" }).click();
  await row("匿名的").getByRole("button", { name: "申请认领" }).click();
  await row("匿名的").getByLabel(/怎么证明/).fill("是我");
  await row("匿名的").getByRole("button", { name: "申请认领" }).click();
  await row("匿名的").getByText("已申请").waitFor();
  assert.equal(claims.filter(text => text.includes("申请认领")).length, 1);

  // Deleting the account asks about the posts first.
  issues[0].labels = issues[0].labels.filter(label => label.name !== "removed");
  later += 2 * 60000;
  await community.goto(origin + base + "community/#/account");
  await community.getByRole("button", { name: "注销账号" }).click();
  const last = community.getByRole("button", { name: "确认注销" });
  await last.waitFor();
  assert.equal(await last.isDisabled(), true);
  await community.getByLabel(/保留作品/).check();
  await shot(community, "community-delete");
  await last.click();
  await community.locator(".top").getByRole("link", { name: "登录" }).waitFor();
  assert.equal(metaOf(issues[0]).author, "Anonymous");

  // Without the service the community still opens.
  down = true;
  issues[2].labels.push({ name: "approved" });
  await fan.page.goto(origin + base + "community/#/works");
  await fan.page.reload();
  await fan.page.locator(".card").getByText("Someone").waitFor();
  down = false;
  assert.deepEqual([...pc.problems, ...fan.problems], []);

  for (const locale of ["zh_CN", "ru_RU"]) {
    await phone.page.evaluate(locale => localStorage.setItem("tzgq.siteLocale", locale), locale);
    await phone.page.goto(origin + base + "privacy/");
    await phone.page.locator("h1").waitFor();
    assert.equal(await phone.page.locator("section").count(), 9);
    assert.ok(await phone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(phone.page, "privacy-" + locale);
  }
  console.log("accounts ok");
} finally {
  await browser.close();
  await service.close();
  await site.close();
}
