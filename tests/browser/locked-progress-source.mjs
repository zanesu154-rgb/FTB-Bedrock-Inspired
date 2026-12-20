import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1600, height: 1000 } });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const hint = () => page.locator(".field").filter({ has: page.getByLabel("未解锁时的进度") }).locator(".field-hint").first();
  const choose = async (label) => {
    await page.getByLabel("未解锁时的进度").selectOption({ label });
  };

  await page.locator('[data-quest="supplies"] svg').click();
  await page.getByLabel("未解锁时的进度").waitFor();
  assert.match(await hint().innerText(), /当前为直接完成（默认）/);

  await page.locator(".tree-entry").filter({ hasText: "远征" }).first().click();
  await choose("先记着，解锁后完成");
  await page.locator('[data-quest="supplies"] svg').click();
  assert.match(await hint().innerText(), /当前为先记着，解锁后完成，来自系列/);

  await page.locator(".tree-entry").filter({ hasText: "主世界的准备" }).first().click();
  await choose("解锁后才计");
  await page.locator('[data-quest="supplies"] svg').click();
  assert.match(await hint().innerText(), /当前为解锁后才计，来自章节/);

  await page.getByRole("button", { name: "在系列中修改" }).click();
  const campaign = page.locator(".tree-entry.active").filter({ hasText: "远征" });
  await campaign.waitFor();
  const field = page.locator("#details-panel [data-locked-progress]");
  await field.waitFor();
  assert.equal(await field.isVisible(), true);
  assert.equal(await page.getByLabel("未解锁时的进度").inputValue(), "remember");
  console.log("locked progress source hints and campaign jump passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
