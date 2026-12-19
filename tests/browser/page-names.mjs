import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const option = page.locator('.page-choice option[value="route"]');
  await page.locator('.tree-entry[aria-label="route"]').click();
  assert.equal(await option.textContent(), "route");
  const language = page.locator("select.locale-picker");
  await language.selectOption("zh_CN");
  const title = page.getByRole("textbox", { name: "页面名称", exact: true });
  await title.fill("第一站");
  await title.press("Tab");
  await page.locator('.tree-entry[aria-label="第一站"]').waitFor();
  assert.equal(await option.textContent(), "第一站");
  await language.selectOption("en_US");
  assert.equal(await option.textContent(), "第一站");
  await page.locator("#details-panel .prop-tabs button").nth(2).click();
  const row = page.locator('[data-lang-key="tzgq.campaign.trail.page.start.route.title"]');
  await row.locator("[data-copy-lang-key]").waitFor();
  await row.locator("input").fill("First stop");
  await row.locator("input").press("Tab");
  await page.locator('.tree-entry[aria-label="First stop"]').waitFor();
  assert.equal(await option.textContent(), "First stop");
  await language.selectOption("zh_CN");
  assert.equal(await option.textContent(), "第一站");
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await page.locator('[data-tour="player"] [data-ui-control="title"]').filter({ hasText: "主世界的准备 · 第一站" }).first().waitFor();
} finally {
  await browser.close();
  await server.close();
}
