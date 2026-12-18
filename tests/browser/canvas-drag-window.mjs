import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const quest = page.locator('.quest-map-svg [data-quest="ready"]');
  await quest.waitFor();
  const position = () => quest.evaluate(node => {
    const matrix = node.transform.baseVal.getItem(0).matrix;
    return [matrix.e, matrix.f];
  });
  const [x, y] = await position();
  const start = await quest.evaluate(node => {
    node.addEventListener("pointermove", event => {
      if (event.clientX >= innerWidth && event.buttons === 1 && node.hasPointerCapture(event.pointerId)) {
        node.dataset.capturedOutside = "true";
      }
    });
    return new DOMPoint(17, 17).matrixTransform(node.getScreenCTM()).toJSON();
  });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y);
  await page.mouse.move(page.viewportSize().width + 30, start.y);
  await page.mouse.move(start.x, start.y);
  assert.equal(await quest.getAttribute("data-captured-outside"), "true");
  // Edge scrolling can move the map while the pointer is outside.
  const end = await quest.evaluate((node, [x, y]) =>
    new DOMPoint(x + 20 + 17, y + 17).matrixTransform(node.ownerSVGElement.getScreenCTM()).toJSON(), [x, y]);
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  await page.mouse.move(start.x, start.y + 50);
  assert.deepEqual(await position(), [x + 20, y]);
  assert.equal(await page.locator(".drag-coordinates").count(), 0);
  // A single undo must revert the committed move, not just a transient preview.
  await page.keyboard.press("Control+z");
  assert.deepEqual(await position(), [x, y]);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
