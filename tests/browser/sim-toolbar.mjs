import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(6000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator(".package-shell").waitFor();
  const tools = page.locator(".canvas-tools");
  const positions = () => page.evaluate(() => [".canvas-content", ".package-shell"].map(selector =>
    document.querySelector(selector).getBoundingClientRect().top));
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  for (const width of [1920, 1440, 1366]) {
    await page.setViewportSize({ width, height: 950 });
    await settle();
    const before = await positions();
    await tools.locator('[data-tour="player-toggle"]').click();
    await tools.locator(".canvas-secondary").waitFor();
    const first = await positions();
    await settle();
    assert.deepEqual(await positions(), first, "no rebound after switching to player view");
    if (width >= 1440) {
      assert.deepEqual(first, before, "canvas and book must not move");
      const controls = [".preview-locale", ".canvas-secondary select", ".canvas-secondary button", ".proof-tools summary"];
      const boxes = await Promise.all(controls.map(selector => tools.locator(selector).boundingBox()));
      for (const [i, box] of boxes.entries()) {
        assert.equal(box.y + box.height / 2, boxes[0].y + boxes[0].height / 2);
        if (i) assert.ok(box.x >= boxes[i - 1].x + boxes[i - 1].width);
      }
    }
    await tools.locator(".segments button").first().click();
    await tools.locator(".canvas-secondary").waitFor({ state: "detached" });
    await settle();
    assert.deepEqual(await positions(), before, "editing restores the original positions");
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
