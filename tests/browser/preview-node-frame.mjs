import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shots = process.env.PREVIEW_FRAME_SHOTS || "/opt/cursor/artifacts";
await mkdir(shots, { recursive: true });

try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  const node = page.locator('.package-node:has([data-preview-quest="ready"])');
  await node.waitFor();
  const button = node.locator(":scope > .json-ui-button");
  const persistent = node.locator(':scope > [data-ui-control="frame"]');
  const shownFrames = () => node.locator('[data-ui-control="frame"]').evaluateAll(elements => elements.filter(element => {
    for (let current = element; current; current = current.parentElement) {
      const style = getComputedStyle(current);
      if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) return false;
    }
    return element.getBoundingClientRect().width > 0;
  }).length);
  const frameVisibility = () => persistent.evaluate(element => getComputedStyle(element).visibility);

  const shot = async (name) => {
    const box = await node.boundingBox();
    const pad = 12;
    await page.screenshot({
      path: `${shots}/${name}.png`,
      clip: { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 },
    });
  };

  assert.equal(await shownFrames(), 1);
  assert.equal(await frameVisibility(), "visible");
  await shot("preview-frame-before");

  await button.hover();
  await page.waitForFunction(element => getComputedStyle(element).visibility === "hidden", await persistent.elementHandle());
  assert.equal(await shownFrames(), 1);
  assert.equal(await frameVisibility(), "hidden");
  await shot("preview-frame-hover");

  await page.getByRole("button", { name: "编辑", exact: true }).hover();
  await page.waitForFunction(element => getComputedStyle(element).visibility === "visible", await persistent.elementHandle());
  assert.equal(await shownFrames(), 1);

  await button.click();
  await page.getByRole("button", { name: "返回" }).click();
  await page.getByRole("button", { name: "编辑", exact: true }).hover();
  await page.waitForFunction(element => getComputedStyle(element).visibility === "visible", await persistent.elementHandle());
  assert.equal(await shownFrames(), 1);
  console.log("preview node keeps a single frame through hover and detail close");
} finally {
  await browser.close();
  await server.close();
}
