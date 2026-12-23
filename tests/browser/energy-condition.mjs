import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The UtilityCraft energy condition: adding, target, amount shorthand and summary (docs/spec/energy-condition.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1500, height: 980 } });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').first().click();
  const toolbar = page.locator(".entry-toolbar");
  await toolbar.getByRole("button", { name: "添加条件" }).click();
  await page.getByRole("menuitem", { name: /^附近机器的能量/ }).click();
  const conditions = page.locator('[data-entry-key^="conditions/"]').last();
  await conditions.waitFor();
  await page.waitForTimeout(400);
  if (!await conditions.locator("label.field").filter({ hasText: /^目标/ }).locator("select").isVisible()) await conditions.locator("header button, header").first().click();
  await conditions.getByText("8 格内有任意机器或电池存有至少 64K DE").first().waitFor();
  const target = conditions.locator("label.field").filter({ hasText: /^目标/ }).locator("select");
  await target.selectOption("battery");
  await conditions.getByText(/创造模式电池/).waitFor();
  const amount = conditions.locator("label.field").filter({ hasText: /^能量（DE）/ }).locator("input");
  await amount.fill("1.5m");
  await amount.press("Enter");
  await conditions.getByText("8 格内有电池存有至少 1.5M DE").first().waitFor();
  await conditions.getByText(/1,500,000 DE/).waitFor();
  await amount.fill("lots");
  await amount.press("Enter");
  assert.equal(await conditions.getByText("8 格内有电池存有至少 1.5M DE").count() > 0, true);
  await target.selectOption("block");
  await conditions.getByText(/utilitycraft:crusher存有至少 1.5M DE/).first().waitFor();
  if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/energy.png" });
  await page.getByRole("button", { name: "校验", exact: true }).click();
  await page.getByText(/没有导入 UtilityCraft/).first().waitFor();
  assert.deepEqual(errors, []);
} finally { await browser.close(); await server.close(); }
