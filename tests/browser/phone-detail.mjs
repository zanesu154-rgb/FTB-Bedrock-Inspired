import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// A quest detail is taller than the compact BTB book; on phones it must still show whole.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const context = await browser.newContext({ locale: "zh-CN", viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const whole = async () => {
    const body = page.locator('.package-shell [data-ui-control="body"]').first();
    await body.waitFor().catch(async error => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/phone-detail.png" }); throw error; });
    await page.waitForTimeout(500);
    const inner = await body.boundingBox(), outer = await page.locator(".package-viewport").boundingBox();
    assert.ok(inner.y >= outer.y - 1 && inner.y + inner.height <= outer.y + outer.height + 1, JSON.stringify([inner, outer]));
  };
  for (const skin of ["btb", "adrift"]) {
    await page.locator('[data-quest="ready"] svg').first().tap();
    await page.getByRole("button", { name: "外观", exact: true }).tap();
    await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption(skin);
    await page.getByRole("combobox", { name: "目标设备", exact: true }).selectOption("phone");
    await page.locator('[data-quest="ready"] svg').first().waitFor();
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
    await whole();
    await page.locator('[data-tour="player-toggle"]').tap();
    await page.locator('[data-preview-quest="ready"]').first().tap();
    await whole();
    await page.locator(".canvas-tools .segments button").first().tap();
    await page.reload();
    await page.locator('[data-quest="ready"] svg').first().waitFor();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
