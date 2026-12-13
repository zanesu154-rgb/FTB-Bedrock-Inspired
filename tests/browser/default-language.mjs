import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const [locale, expected] of [["en-GB", "en_US"], ["zh-TW", "zh_CN"], ["zh-CN", "zh_CN"], ["fr-FR", "en_US"]]) {
    const page = await browser.newPage({ locale, viewport: { width: 1440, height: 950 } });
    page.setDefaultTimeout(8000);
    await page.addInitScript(() => localStorage.setItem("btb.tour.v1.seen", "1"));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const previewLanguage = page.locator(".locale-picker");
    const site = page.locator(".site-language:visible");
    async function check(ui, content) {
      await previewLanguage.waitFor();
      assert.equal(await page.locator("html").getAttribute("lang"), ui === "en_US" ? "en" : "zh-CN", locale);
      assert.equal(await previewLanguage.inputValue(), content, locale);
    }
    await check(expected, expected);
    const other = expected === "en_US" ? "zh_CN" : "en_US";
    await site.click();
    await page.reload();
    await check(other, expected);
    await previewLanguage.selectOption(other);
    await page.reload();
    await check(other, other);
    await page.close();
    console.log(locale, "passed");
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
