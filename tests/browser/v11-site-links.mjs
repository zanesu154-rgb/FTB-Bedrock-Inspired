import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { chromium } from "playwright-core";
import { build, preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const { port } = server.httpServer.address();
  const url = `http://127.0.0.1:${port}${base}`;
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => localStorage.setItem("btb.tour.v1.seen", "1"));
  await page.goto(url);
  await page.locator(".quest-map-svg").waitFor();
  assert.equal(await page.locator('script[data-vercount]').count(), 0);
  await page.locator(".file-menu summary").first().click();
  await page.getByRole("button", { name: "支持作者" }).click();
  await page.getByRole("img", { name: "微信" }).waitFor();
  await page.getByRole("button", { name: "支付宝" }).click();
  await page.getByRole("img", { name: "支付宝" }).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "关闭" }).click();
  await page.locator(".file-menu summary").first().click();
  await page.getByRole("button", { name: "反馈与建议" }).click();
  const report = page.getByRole("link", { name: "报告问题" });
  assert.match(await report.getAttribute("href"), /template=bug\.yml/);
  assert.match(await report.getAttribute("href"), /version=1\.0\.0/);
  assert.match(await report.getAttribute("href"), /language=zh_CN/);
  const diagnostics = await page.locator("[data-diagnostics]").innerText();
  assert.match(diagnostics, /1\.0\.0/);
  assert.doesNotMatch(diagnostics, /tzgq\.campaign/);
  assert.equal(await page.getByRole("link", { name: "加入 Discord" }).getAttribute("href"), "https://discord.gg/dN8xkz7Quu");
  await page.getByRole("dialog").getByRole("button", { name: "关闭" }).click();
  for (let i = 0; i < 3; i++) {
    await page.locator(".file-menu summary").first().click();
    await page.getByRole("button", { name: "反馈与建议" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "关闭" }).click();
  }
  assert.equal(await page.locator("script[data-vercount]").count(), 0);

  await page.evaluate(() => localStorage.setItem("tzgq.siteLocale", "en_US"));
  await page.reload();
  await page.locator(".quest-map-svg").waitFor();
  await page.locator(".file-menu summary").first().click();
  await page.getByRole("button", { name: "Support the author" }).click();
  await page.getByRole("img", { name: "Alipay" }).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.locator(".file-menu summary").first().click();
  await page.getByRole("button", { name: "Feedback" }).click();
  assert.match(await page.getByRole("link", { name: "Suggest a change" }).getAttribute("href"), /template=feature\.yml/);
  await page.close();

  process.env.VITE_ENABLE_VERCOUNT = "1";
  await build({ build: { outDir: "dist-vercount", emptyOutDir: true } });
  const counted = await preview({ base, preview: { host: "127.0.0.1", port: 0 }, build: { outDir: "dist-vercount" } });
  try {
    const countedPort = counted.httpServer.address().port;
    const production = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
    production.setDefaultTimeout(8000);
    await production.addInitScript(() => localStorage.setItem("btb.tour.v1.seen", "1"));
    await production.goto(`http://127.0.0.1:${countedPort}${base}`);
    await production.locator(".quest-map-svg").waitFor();
    assert.equal(await production.locator("script[data-vercount]").count(), 1);
    for (let i = 0; i < 3; i++) {
      await production.locator(".file-menu summary").first().click();
      await production.getByRole("button", { name: "反馈与建议" }).click();
      await production.getByRole("dialog").getByRole("button", { name: "关闭" }).click();
      assert.equal(await production.locator("script[data-vercount]").count(), 1);
    }
    await production.close();
  } finally {
    await counted.close();
    await rm("dist-vercount", { recursive: true, force: true });
  }
} finally {
  await browser.close();
  await server.close();
}
