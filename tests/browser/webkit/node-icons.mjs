import { decode } from "fast-png";
import { skipStartupDialogs } from "../helpers/startup.mjs";
import assert from "node:assert/strict";
import { webkit } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await webkit.launch();
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const nodes = page.locator(".quest-map-svg [data-quest]");
  await nodes.first().waitFor();
  await nodes.first().tap();
  const appearance = page.locator(".inspector-quest summary").filter({ hasText: /^外观/ });
  await appearance.click();
  const square = page.locator(".shape-picker button").nth(1);
  await square.scrollIntoViewIfNeeded();

  async function verify(name) {
    await page.locator('.package-preview[data-preview-ready="true"]').waitFor();
    const icons = nodes.locator(".node-icon");
    assert.equal(await nodes.count(), 3);
    assert.equal(await icons.count(), 3);
    await icons.evaluateAll(elements => Promise.all(elements.map(async icon => {
      const img = new Image();
      img.src = icon.getAttribute("href");
      await img.decode();
      if (!img.naturalWidth || getComputedStyle(icon).opacity === "0") throw Error("Missing icon");
    })));
    await page.evaluate(() => document.fonts.ready);
    const png = decode(await page.screenshot({ path: process.env.WEBKIT_SHOTS && `${process.env.WEBKIT_SHOTS}/${name}.png` }));
    for (const icon of await icons.all()) {
      const box = await icon.boundingBox();
      // Sample inside the icon, away from the frame and selection ring.
      const colors = new Set();
      const scale = png.width / 390;
      for (let y = 0.2; y < 0.8; y += 0.02) for (let x = 0.2; x < 0.8; x += 0.02) {
        const index = (Math.floor((box.y + box.height * y) * scale) * png.width + Math.floor((box.x + box.width * x) * scale)) * png.channels;
        colors.add(png.data.slice(index, index + 3).join(","));
      }
      assert.ok(colors.size >= 4, `${name}: blank node icon (${colors.size} colors)`);
    }
  }
  await verify("before");
  const frame = nodes.first().locator(".node-frame");
  const initial = await frame.getAttribute("href");
  await square.tap();
  assert.equal(await square.getAttribute("aria-pressed"), "true");
  assert.notEqual(await frame.getAttribute("href"), initial);
  await verify("after");
} finally {
  await browser.close();
  server.httpServer.close();
}
