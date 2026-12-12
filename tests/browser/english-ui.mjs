import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(6000);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const site = page.locator(".site-language:visible");
  const locale = page.locator(".locale-picker");
  const font = selector => page.locator(selector).first().evaluate(el => getComputedStyle(el).fontFamily);
  await locale.selectOption("zh_CN");
  await site.click();
  await page.locator(".view-menu summary").click();
  const panel = page.getByRole("group", { name: "Properties panel" });
  await panel.getByText("Docked").waitFor();
  await panel.getByText("Drawer").waitFor();
  assert.equal(await page.evaluate(async () => (await document.fonts.load("16px Mojangles", "Properties")).length), 1);
  assert.match(await font(".properties-mode button"), /^Mojangles/);
  assert.match(await font(".package-shell"), /^Unifont/);
  await page.locator(".view-menu summary").click();
  await page.getByRole("button", { name: "Skin", exact: true }).click();
  await page.getByRole("button", { name: "Upload PNG icon" }).waitFor();
  assert.doesNotMatch(await page.locator(".prop").innerText(), /\p{Script=Han}/u);
  await site.click();
  await locale.selectOption("en_US");
  assert.match(await font("body"), /^Unifont/);
  assert.match(await font(".package-shell"), /^Mojangles/);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
