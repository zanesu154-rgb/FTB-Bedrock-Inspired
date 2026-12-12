import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(6000);
  await page.addInitScript(() => localStorage.setItem("tzgq.editLocale", "en_US"));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const locale = page.locator(".locale-picker");
  const site = page.locator(".site-language:visible");
  await locale.selectOption("zh_CN");
  await page.locator('[data-quest="supplies"] svg').first().click();
  const title = page.locator(".prop").getByLabel("标题", { exact: true }).first();
  assert.equal(await title.inputValue(), "远征补给");
  await site.click();
  const englishTitle = page.locator(".prop").getByLabel("Title", { exact: true }).first();
  assert.equal(await englishTitle.inputValue(), "远征补给");
  await englishTitle.fill("新补给");
  await englishTitle.press("Enter");
  await locale.selectOption("en_US");
  assert.equal(await englishTitle.inputValue(), "Field Supplies");
  await site.click();
  assert.equal(await title.inputValue(), "Field Supplies");
  await title.fill("New Supplies");
  await title.press("Enter");
  await locale.selectOption("zh_CN");
  assert.equal(await title.inputValue(), "新补给");
  await site.click();
  await page.locator(".tree-tools").getByText("+ New group").click();
  const group = page.locator(".tree-rename");
  assert.equal(await group.inputValue(), "新分组");
  await group.fill("分组甲");
  await group.press("Enter");
  await locale.selectOption("en_US");
  assert.equal(await page.locator(".tree-group").first().getAttribute("aria-label"), "New group");
  await locale.selectOption("zh_CN");
  assert.equal(await page.locator(".tree-group").first().getAttribute("aria-label"), "分组甲");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
