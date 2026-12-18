import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const { port } = server.httpServer.address();
  const url = `http://127.0.0.1:${port}${base}`;
  for (const [locale, label] of [["zh-CN", "同时导出电脑版和手机版"], ["en-US", "Export desktop and phone together"]]) {
    const page = await browser.newPage({ locale, viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(8000);
    await skipStartupDialogs(page);
    await page.addInitScript((code) => {
      if (code === "en-US") localStorage.setItem("tzgq.siteLocale", "en_US");
    }, locale);
    await page.goto(url);
    await page.locator(".quest-map-svg").waitFor();
    const exportName = locale === "zh-CN" ? "导出附加包" : "Export add-on";
    await page.getByRole("button", { name: exportName, exact: true }).click();
    const box = page.getByRole("checkbox", { name: label });
    await box.waitFor();
    assert.equal(await box.isChecked(), false);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
