import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
  await page.goto(url);
  const fileMenu = page.getByText("文件", { exact: true });
  await fileMenu.click();
  const status = page.locator(".file-menu .pack-catalog-import small[role=status]");
  await page.route("**/assets/scriptDimensions-*.js", route => route.abort());
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify({ header: { name: "World testing", uuid: "11111111-1111-4111-8111-111111111111", version: [1, 0, 0] } }));
  zip.file("scripts/main.js", 'event.dimensionRegistry.registerCustomDimension("ms:inner_world")');
  zip.file("biomes/custom.json", JSON.stringify({ "minecraft:biome": { description: { identifier: "ms:grove" } } }));
  zip.file("texts/zh_CN.lang", "dimension.ms:inner_world.name=内世界\nbiome.ms:grove.name=树丛");
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "world.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.getByText("网站已更新，请刷新页面后重试").waitFor();
  await status.waitFor({ state: "hidden" });
  assert.doesNotMatch(await page.locator("body").innerText(), /dynamically imported module|scriptDimensions-/);
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "立即刷新" }).click()]);
  await fileMenu.waitFor();
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("vite:preloadError"),
    { payload: new TypeError("Failed to fetch dynamically imported module") })));
  assert.equal(await page.locator(".site-update").count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
