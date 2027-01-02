import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The manual: contents, search, languages, colours and reading without scripts (docs/spec/user-manual.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const root = `http://127.0.0.1:${server.httpServer.address().port}${base}manual/`;
const shot = (page, name) => process.env.BOARD_SHOTS ? page.screenshot({ path: `${process.env.BOARD_SHOTS}/manual-${name}.png` }) : undefined;
try {
  for (const phone of [false, true]) {
    const context = await browser.newContext({ locale: "zh-CN", colorScheme: "dark", viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 }, isMobile: phone, hasTouch: phone });
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(root);
    await page.waitForURL("**/manual/zh/");
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    await shot(page, phone ? "home-phone" : "home");
    await page.locator("article .cards a").first().click();
    await page.waitForURL("**/manual/zh/first-book/");
    await page.locator("article img").first().scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector("article img").naturalWidth > 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, phone ? "article-phone" : "article");

    const contents = page.locator(phone ? ".contents-small" : "nav.contents");
    assert.equal(await page.locator("nav.contents").isVisible(), !phone);
    if (phone) await contents.locator("summary").click();
    assert.equal(await contents.locator('[aria-current="page"]').count(), 1);
    await contents.getByRole("link", { name: "装进游戏" }).click();
    await page.waitForURL("**/manual/zh/install/");

    const search = page.getByRole("searchbox");
    await search.fill("指南针");
    const found = page.locator(".results a").first();
    await found.getByText("装进游戏 › 3. 打开任务书").waitFor();
    await shot(page, phone ? "search-phone" : "search");
    await search.press("Enter");
    await page.waitForURL(url => decodeURIComponent(url.hash) === "#3-打开任务书");
    await search.fill("qqqq");
    await page.getByText("没有找到").waitFor();
    await page.keyboard.press("Escape");

    await page.locator(".languages").getByRole("link", { name: "English" }).click();
    await page.waitForURL("**/manual/en/install/");
    await page.getByRole("heading", { level: 1, name: "Put it in the game" }).waitFor();
    assert.ok(await page.locator(".untranslated").isHidden());
    await page.evaluate(() => { localStorage.setItem("tzgq.siteLocale", "ja_JP"); localStorage.setItem("btb.editorTheme", JSON.stringify({ theme: "light" })); });
    await page.goto(root);
    await page.waitForURL("**/manual/en/");
    assert.ok(await page.locator(".untranslated").isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
    assert.deepEqual(errors, []);
    await context.close();
  }
  // The first entry of the editor's menu, in the language of the site.
  for (const [locale, name, path] of [["zh-CN", "使用手册", "zh"], ["ja-JP", "使い方", "en"]]) {
    const context = await browser.newContext({ locale, viewport: { width: 1280, height: 860 } }), page = await context.newPage();
    await skipStartupDialogs(page);
    await page.goto(root.replace(/manual\/$/, ""));
    await page.locator('[data-quest="ready"] svg').first().waitFor();
    await page.locator('[data-tour="file-toggle"]').first().click();
    const entry = page.locator(".main-drawer button").first();
    assert.equal(await entry.innerText(), name);
    if (process.env.BOARD_SHOTS) await page.waitForTimeout(500);
    await shot(page, "menu-" + path);
    const [opened] = await Promise.all([context.waitForEvent("page"), entry.click()]);
    await opened.waitForURL(`**/manual/${path}/`);
    await context.close();
  }
  const plain = await browser.newPage({ javaScriptEnabled: false });
  await plain.goto(root + "zh/install/");
  assert.ok(await plain.getByText("/give @s tzgq:quest_book").isVisible());
  assert.ok(await plain.getByRole("searchbox").isHidden());
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
