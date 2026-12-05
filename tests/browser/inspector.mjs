import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
    await page.goto(`http://127.0.0.1:${port}${base}`);
    await page.locator('[data-quest="supplies"] svg').click();
    const form = page.locator(".inspector-quest");
    await form.waitFor();
    for (const label of ["条件", "奖励", "外观"]) {
      await form.locator("summary").filter({ hasText: new RegExp(`^${label}`) }).click();
    }
    await page.evaluate(() => document.fonts.ready);
    if (process.argv[2]) await page.screenshot({ path: process.argv[2], animations: "disabled" });
    if (process.env.BASELINE !== "1") {
      assert(await form.locator(".entry-card").count() >= 2);
    }
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
