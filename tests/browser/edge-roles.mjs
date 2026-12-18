import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(6000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const svg = page.locator(".quest-map-svg");
  const line = svg.locator('[data-edge="ready:supplies"]');
  await line.waitFor();
  const count = await svg.locator("[data-edge]").count();
  const choose = async (name) => {
    const point = await line.evaluate((el) => {
      const p = el.getPointAtLength(el.getTotalLength() * 0.68).matrixTransform(el.getScreenCTM());
      return { x: p.x, y: p.y };
    });
    await page.mouse.click(point.x, point.y, { button: "right" });
    await page.locator(".editor-context-menu").getByText(name, { exact: true }).click();
  };
  await choose("隐藏连线");
  const dash = svg.locator("[data-hidden-edge]");
  await dash.waitFor();
  await svg.locator('[data-quest="ready"]').hover();
  await svg.locator('[data-hover-edge="outgoing"]').first().waitFor();
  assert.equal(await line.locator("..").locator("[data-hover-edge]").count(), 0);
  await choose("显示连线");
  await dash.waitFor({ state: "detached" });
  await svg.locator('[data-quest="supplies"]').click();
  await page.getByLabel("隐藏指向本任务的连线").check();
  await dash.waitFor();
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await page.locator('button[data-preview-quest="ready"]').hover();
  const controls = page.locator('[data-ui-control^="edge_"]');
  await controls.first().waitFor();
  assert.equal(await controls.count(), count - 1);
} finally {
  await browser.close();
  server.httpServer.close();
}
