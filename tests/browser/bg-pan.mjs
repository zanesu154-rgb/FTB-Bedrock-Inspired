import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { encode } from "fast-png";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator(".tree-entry.active").last().click();
  const panel = page.locator("[data-page-layers]");
  await panel.waitFor();
  const picker = panel.locator('input[type="file"]');
  // Keep one image attached to the page and the other to the viewport.
  for (const [i, name] of ["sky.png", "diamond.png"].entries()) {
    const data = new Uint8Array(160 * 96 * 4);
    for (let j = 0; j < data.length; j += 4) data.set(i ? [250, 187, 52, 160] : [35, 102, 157, 255], j);
    const buffer = Buffer.from(encode({ width: 160, height: 96, data, channels: 4 }));
    await picker.setInputFiles({ name, mimeType: "image/png", buffer });
    await panel.getByText(name, { exact: false }).first().waitFor({ state: "attached" });
    await page.waitForFunction(n => document.querySelectorAll('.quest-map-svg image[href^="blob:"]').length >= n, i+1);
  }
  await panel.locator("select").filter({ has: page.locator('option[value="fixed"]') }).selectOption("fixed");
  const stage = page.locator(".quest-map-stage");
  await stage.locator("[data-quest]").first().waitFor();
  const rect = await stage.boundingBox();
  const x = rect.x + rect.width * 0.76, y = rect.y + rect.height * 0.75;
  await page.mouse.move(x, y);
  await page.keyboard.down("Control");
  await page.mouse.down();
  await stage.evaluate(el => {
    const [bg, fixed] = el.querySelectorAll("[data-layer] image");
    const node = el.querySelector("[data-quest]");
    window.panFrames = [];
    function sample() {
      const a = bg.getBoundingClientRect(), b = node.getBoundingClientRect(), c = fixed.getBoundingClientRect();
      window.panFrames.push({ left: el.scrollLeft, top: el.scrollTop, dx: a.x - b.x, dy: a.y - b.y,
        fixedX: c.x, fixedY: c.y, nodeX: b.x, mounted: [bg, node, fixed].every(item => item.isConnected) });
      window.nextFrame = requestAnimationFrame(sample);
    }
    sample();
  });
  await page.mouse.move(x - 130, y - 70, { steps: 24 });
  await page.mouse.up();
  await page.keyboard.up("Control");
  const frames = await page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    cancelAnimationFrame(window.nextFrame);
    return window.panFrames;
  });
  const first = frames[0], last = frames.at(-1);
  assert.ok(last.left - first.left > 100 && last.top - first.top > 50 && first.nodeX - last.nodeX > 50);
  assert.ok(new Set(frames.map(frame => frame.left)).size >= 5);
  for (const frame of frames) {
    assert.ok(frame.mounted);
    for (const key of ["dx", "dy", "fixedX", "fixedY"]) {
      assert.ok(Math.abs(frame[key] - first[key]) < 0.5, key + " drifted: " + JSON.stringify(frame));
    }
  }
} finally {
  await browser.close();
  await server.close();
}
