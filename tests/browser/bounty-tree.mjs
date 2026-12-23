import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// On a phone the bounty list stays under the canvas; a second press edits.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await (await browser.newContext({ locale: "zh-CN", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  page.setDefaultTimeout(15000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const tab = name => page.locator(".phone-tabs").getByRole("button", { name, exact: true });
  const on = name => page.waitForFunction(text => [...document.querySelectorAll(".phone-tabs button")].some(button => button.textContent.trim() === text && button.getAttribute("aria-pressed") === "true"), name);
  const list = page.locator(".bounty-tree");
  await tab("章节总览").tap();
  await page.locator("#tree-panel").getByRole("button", { name: "悬赏榜", exact: true }).tap();
  // Without a board the properties open, because that is where one is made.
  await on("章节详情");
  await page.getByRole("button", { name: "启用悬赏榜" }).tap();

  await page.locator('[data-quest="ready"] svg').first().waitFor({ state: "hidden" });
  await tab("章节总览").tap();
  await page.locator(".tree-page, .page-btn, .tree-entry", { hasText: "route" }).first().tap();
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  await tab("章节总览").tap();
  await page.locator("#tree-panel [data-board]").first().tap();
  await page.locator('[data-ui-control="tzgq_bounty_board"], [data-ui-control^="bounty_slot_"]').first().waitFor();
  await on("章节总览");

  const offer = list.locator("[data-bounty]").first();
  await offer.tap();
  await on("章节总览");
  assert.equal(await page.locator(".detail-editor").count(), 0);
  await page.waitForTimeout(500);
  await offer.tap();
  await offer.tap();
  await page.locator(".detail-editor").waitFor();
  await on("章节总览");
  await page.keyboard.press("Escape");

  // Settings without a place on the canvas open the properties.
  await page.waitForTimeout(500);
  const pool = list.locator("[data-bounty-pool]").first();
  await pool.tap();
  await on("章节总览");
  await pool.tap();
  await on("章节详情");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
