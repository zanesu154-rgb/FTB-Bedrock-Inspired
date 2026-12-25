import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const root = "http://127.0.0.1:" + server.httpServer.address().port + base;
const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 390, height: 915 } });
page.setDefaultTimeout(12000);
await skipStartupDialogs(page);
await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
let uses = 0;
await page.route("**/api/items/*/use", (r) => {
  assert.equal(r.request().method(), "POST");
  uses++;
  return r.fulfill({ status: 503 });
});
let failIndex = true,
  posts = 0,
  backup;
const item = {
  id: "sample",
  title: "<script>window.xss=1</script>",
  type: "template",
  license: "CC0",
  description: "**demo** <script>bad()</script>",
  stats: { downloads: 30, uses: 15 },
  shape: {
    chapters: 1,
    quests: 2,
    chapterList: [{ name: "Chapter A", quests: 2 }],
    preview: {
      nodes: [
        { x: 0, y: 50, kind: "start" },
        { x: 100, y: 50, kind: "end" },
      ],
      edges: [[0, 1]],
    },
  },
  author: "Tester",
  requiredAddons: [{ name: "Extras", url: "https://modrinth.com/demo" }],
  language: "zh_CN",
  hasScripts: false,
  approvedAt: "2026-01-01",
  screenshots: [],
  downloads: { backup: "https://zanesu154-rgb.github.io/BTB-Community/community/templates/sample.json" },
};
await page.route("**/community/index.json", (route) => {
  if (failIndex) {
    failIndex = false;
    return route.fulfill({ status: 500 });
  }
  return route.fulfill({
    json: {
      version: 1,
      generatedAt: "2026",
      items: [
        item,
        {
          ...item,
          id: "private",
          title: "No edits",
          license: "仅供下载游玩",
          shape: undefined,
          stats: undefined,
          requiredAddons: ["Legacy"],
        },
        {
          ...item,
          id: "work",
          type: "work",
          title: "work",
          featured: true,
          stats: { downloads: 80 },
          downloads: { pc: root + "pc.mcaddon", mobile: root + "mobile.mcaddon" },
        },
        {
          ...item,
          id: "latest",
          type: "work",
          title: "latest",
          featured: true,
          approvedAt: "2026-03-01",
          downloads: { pc: root + "pc.mcaddon" },
        },
      ],
    },
  });
});
const downloads = [];
await page.route(item.downloads.backup, (route) => {
  downloads.push(route.request().url());
  if (backup === null) return route.abort();
  return route.fulfill({
    body: backup,
    contentType: "application/json",
    headers: { "Access-Control-Allow-Origin": "*" },
  });
});
await page.route(/^https:\/\/(?:api\.)?github\.com\/.*\/releases\//, (route) => {
  downloads.push(route.request().url());
  return route.abort();
});
await page.route("https://js.hcaptcha.com/**", (route) =>
  route.fulfill({
    contentType: "application/javascript",
    body: 'window.hcaptcha={render(el,o){o.callback("mock");return "widget"},remove(){}}',
  }),
);
await page.route("**/api/submissions/*/status", (r) => r.fulfill({ json: { status: "approved" } }));
await page.route("**/api/submissions", async (route) => {
  const req = route.request();
  if (req.method() !== "POST")
    return route.fulfill({
      status: 204,
      headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "POST" },
    });
  const data = await new Response(req.postDataBuffer(), {
    headers: { "content-type": req.headers()["content-type"] },
  }).formData();
  assert.equal(data.get("hcaptchaToken"), "mock");
  assert.equal(JSON.parse(data.get("meta")).author, "Tester");
  assert.deepEqual(JSON.parse(data.get("meta")).requiredAddons, [
    { name: "Extra", url: "https://mcpedl.com/demo" },
  ]);
  assert.equal(JSON.parse(data.get("meta")).description, "**demo** <test>");
  assert.equal(JSON.parse(data.get("meta")).license, "仅供下载游玩");
  assert.ok(data.get("screenshot_0").size > 100);
  assert.equal(await data.get("mcaddon_pc").slice(0, 2).text(), "PK");
  assert.equal(data.has("mcaddon_mobile"), false);
  assert.equal(JSON.parse(data.get("meta")).hasScripts, true);
  backup = await data.get("backup").text();
  return ++posts === 1
    ? route.fulfill({ status: 400, json: { error: "invalid" } })
    : route.fulfill({ status: 201, json: { id: "sample", issueNumber: 42 } });
});
const text = (s) => page.getByText(s, { exact: true });
const click = (s) => text(s).first().click();
try {
  await page.goto(root + "community/");
  await click("重试");
  await page.getByRole("searchbox").fill("no edits");
  assert.equal(await page.locator("article").count(), 1);
  await click("No edits");
  await page.waitForURL("**/#/item/private");
  assert.equal(await text("用作模板").count(), 0);
  assert.equal(await page.locator(".chapters,.counts,.graph i").count(), 0);
  await page.locator(".detail > a").click();
  await page.getByRole("searchbox").fill("extras");
  assert.equal(await page.locator("article").count(), 1);
  await page.getByRole("searchbox").fill("");
  assert.equal(await page.locator("article").count(), 2);
  assert.equal(await page.locator(".graph i").count(), 2);
  assert.equal(await page.locator(".graph line").count(), 1);
  assert.equal((await page.locator(".phone-action").first().boundingBox()).width, 44);
  assert.equal((await page.locator(".graph").first().boundingBox()).width, 64);
  await click(item.title);
  await page.waitForURL("**/#/item/sample");
  await page.reload();
  await text("用作模板").waitFor();
  assert.equal(await page.locator("article script").count(), 0);
  await page
    .locator(".chapters")
    .getByText(/Chapter A/)
    .waitFor();
  assert.equal(await page.locator("dd a").getAttribute("href"), "https://modrinth.com/demo");
  assert.equal(await text("用作模板").getAttribute("href"), "../?template=sample");
  assert.ok(await page.locator(".community-site").evaluate((el) => el.scrollWidth <= el.clientWidth));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.locator(".detail > a").click();
  await click("玩任务书");
  await page.locator(".feature").waitFor();
  assert.equal(await page.locator(".feature h2").innerText(), "latest");
  assert.equal(await page.locator(".feature .summary").innerText(), "demo <script>bad()</script>");
  await click("有手机版");
  assert.equal(await page.locator("article").count(), 1);
  await click("全部");
  await page.locator(".sort select").selectOption("popular");
  assert.equal(await page.locator("article h2").first().innerText(), "work");
  await page.goto(root + "community/");
  await page.waitForURL("**/#/works");
  await page.locator(".feature").waitFor();
  await page.evaluate(() => localStorage.setItem("btb.editorTheme", JSON.stringify({ theme: "dark" })));
  await page.reload();
  await page.locator("html[data-theme=dark] .feature").waitFor();
  await page.locator(".grid article h2 a").first().click();
  await page.locator(".box .solid").waitFor();
  assert.equal(await page.locator(".box .solid").getAttribute("href"), root + "pc.mcaddon");
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(root + "community/#/templates");
  await page.locator(".templates .grid").waitFor();
  await page.getByRole("button", { name: "开放许可" }).click();
  assert.equal(await page.locator(".grid article").count(), 1);
  await page.locator(".grid .actions a").first().click();
  await page.locator(".detail .graph").waitFor();
  await page.locator(".detail > a").click();
  await page.locator(".top nav").getByText("投稿", { exact: true }).click();
  await page.locator("dialog[open] .co-form").waitFor();
  await page.keyboard.press("Escape");
  await page.goto(root);
  await page.locator(".package-shell").waitFor();
  await page.locator(".main-menu > summary").click();
  await click("投稿到社区");
  const dialog = page.locator("dialog[open]");
  const action = () => dialog.locator(".modal-action").click();
  await dialog.getByLabel("项目备份").check();
  await action();
  await click("截取当前页");
  await dialog.locator("img").waitFor();
  await action();
  await dialog.locator("textarea").first().fill("**demo** <test>");
  await dialog.getByText("预览", { exact: true }).click();
  assert.equal(await dialog.locator(".community-prose strong").innerText(), "demo");
  await dialog.getByText("编辑", { exact: true }).click();
  await dialog.getByText("添加", { exact: true }).click();
  await dialog.locator("section input").first().fill("Extra");
  await dialog.locator("input[type=url]").fill("https://evil.example");
  await dialog.getByRole("alert").waitFor();
  await dialog.locator("input[type=url]").fill("https://mcpedl.com/demo");
  await dialog.getByLabel("署名", { exact: true }).fill("Tester");
  await dialog.locator("input[type=checkbox]").check();
  await action();
  await action();
  await dialog.getByRole("alert").waitFor();
  await action();
  await dialog.getByText(/已提交.*#42/).waitFor();
  assert.equal(posts, 2);
  await action();
  await page.locator(".main-menu > summary").click();
  await click("投稿到社区");
  await click("投稿历史");
  await click("查询状态");
  await dialog.getByText(/已通过/).waitFor();
  await page.goto(root + "?template=sample");
  await dialog.getByText(/Tester/).waitFor();
  await action();
  await dialog.waitFor({ state: "hidden" });
  await page.waitForURL(root);
  assert.equal(uses, 1);
  await page
    .locator(".main-menu [aria-current=true]")
    .filter({ hasText: item.title })
    .waitFor({ state: "attached" });
  await page.locator(".main-menu > summary").click();
  await page.locator('[data-tour="new-project"]').click();
  await click("社区模板");
  await dialog.getByText(item.title).waitFor();
  assert.equal(await dialog.locator("article").count(), 1);
  await dialog.locator("article button").click();
  await dialog.getByText(/Tester/).waitFor();
  await dialog.getByText("取消").click();
  backup = "{}";
  await page.goto(root + "?template=sample");
  await dialog.getByRole("alert").waitFor();
  assert.ok(await dialog.locator(".modal-action").isDisabled());
  backup = null;
  await page.reload();
  await dialog.getByRole("alert").waitFor();
  assert.ok(await dialog.locator(".modal-action").isDisabled());
  assert.deepEqual(downloads, Array(4).fill(item.downloads.backup));
  assert.equal(uses, 1);
  await page.goto(root + "?community=history");
  await dialog.getByText(/已通过/).waitFor();
  console.log("community ok");
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(-520));
  throw e;
} finally {
  await browser.close();
  await server.close();
}
