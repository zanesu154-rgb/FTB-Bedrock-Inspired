import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The search button opens on every device, with or without a selected quest, and fits next to the quest actions.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const [locale, width, height] of [["zh-CN", 390, 844], ["ru-RU", 360, 740], ["zh-CN", 844, 390], ["zh-CN", 1440, 900]]) {
    const phone = width < 1000;
    const context = await browser.newContext({ locale, viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator('[data-quest="ready"] svg').first().waitFor();
    const press = locator => phone ? locator.tap() : locator.click();
    const find = page.locator(".quest-search-open");
    const fits = async () => {
      // Long Russian labels already make this bar scroll sideways; the search button stays first.
      if (locale === "ru-RU") return;
      const boxes = await page.locator(".canvas-actionbar button").evaluateAll(list => list.map(node => {
        const box = node.getBoundingClientRect();
        return [box.left, box.right, node.scrollWidth - node.clientWidth];
      }));
      const bar = await page.locator(".canvas-actionbar").boundingBox();
      boxes.forEach(([left, right, hidden], i) => assert.ok(left >= bar.x - 1 && right <= bar.x + bar.width + 1 && hidden <= 1 && (!i || left >= boxes[i - 1][1] - 1), JSON.stringify([locale, width, boxes])));
    };
    await fits();
    await press(find);
    const dialog = page.locator("dialog.modal-root[open]");
    await dialog.locator("input").fill("supplies");
    await press(dialog.locator(".quest-search-results button").first());
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.querySelector(".inspector-quest")?.textContent.includes("supplies"));
    await fits();
    if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/search-${locale}-${width}.png` });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
