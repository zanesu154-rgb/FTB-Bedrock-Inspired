import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const [locale, expected] of [["en-GB", "en_US"], ["zh-TW", "zh_CN"], ["zh-CN", "zh_CN"], ["de-DE", "en_US"]]) {
    const page = await browser.newPage({ locale, viewport: { width: 1440, height: 950 } });
    page.setDefaultTimeout(8000);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const previewLanguage = page.locator(".locale-picker");
    const site = page.locator(".site-language:visible");
    async function check(ui, content) {
      // React updates the document language in an effect after the picker mounts.
      await page.waitForFunction(lang => document.documentElement.lang === lang,
        ui === "en_US" ? "en" : "zh-CN");
      await previewLanguage.waitFor();
      assert.equal(await page.locator("html").getAttribute("lang"), ui === "en_US" ? "en" : "zh-CN", locale);
      assert.equal(await previewLanguage.inputValue(), content, locale);
    }
    await check(expected, expected);
    const other = expected === "en_US" ? "zh_CN" : "en_US";
    await site.click();
    await page.locator('.language-menu button[lang="' + other.replace("_","-") + '"]').click();
    await page.reload();
    await check(other, expected);
    await previewLanguage.selectOption(other);
    // setLocale schedules persistSession without awaiting it. Reload only after
    // a separate read-only transaction can observe this fresh context's session.
    await page.waitForFunction(expectedLocale => new Promise((resolve, reject) => {
      const request = indexedDB.open("tzgq");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction("sessions").objectStore("sessions").getAll();
        read.onsuccess = () => resolve(read.result.some(row => row.locale === expectedLocale));
        read.onerror = () => reject(read.error);
        db.close();
      };
    }), other);
    await page.reload();
    await check(other, other);
    await page.close();
    console.log(locale, "passed");
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
