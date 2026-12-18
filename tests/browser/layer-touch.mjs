import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { encode } from "fast-png";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const buffer = Buffer.from(encode({ width: 96, height: 48, channels: 4, data: new Uint8Array(96 * 48 * 4).fill(255) }));

async function setup(mobile) {
  const page = await browser.newPage({ locale: "zh-CN", hasTouch: mobile, isMobile: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1640, height: 1000 } });
  page.setDefaultTimeout(12000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator(".tree-entry.active").last().click();
  if (mobile) {
    assert.ok(await page.locator("#details-panel").isHidden());
    await page.locator(".phone-tabs button:last-child").tap();
    await page.locator("#details-panel").waitFor();
  }
  const panel = page.locator("[data-page-layers]");
  await panel.locator('input[type="file"]').setInputFiles({ name: "touch.png", mimeType: "image/png", buffer });
  const field = id => panel.locator(`[data-layer-field="${id}"]`);
  const input = async (id, value) => {
    await field(id).fill(String(value));
    await field(id).press("Enter");
  };
  await panel.getByRole("button", { name: "解锁调整" }).click();
  const resize = page.locator("[data-layer-resize]");
  const outline = page.locator(".background-handles");
  const geometry = () => page.locator("[data-layer] image").evaluate(el =>
    Object.fromEntries(["x", "y", "width", "height"].map(k => [k, Number(el.getAttribute(k))])));
  await resize.waitFor();
  return { page, resize, outline, geometry, field, input };
}

try {
  {
    const { page, resize, outline, geometry, field, input } = await setup(false);
    await input("width", 120);
    assert.equal(await field("height").inputValue(), "60");
    await input("height", 48);
    assert.equal(await field("width").inputValue(), "96");
    await input("scale", 125);
    assert.equal(await field("width").inputValue(), "120");
    assert.equal(await field("height").inputValue(), "60");
    await input("scale", 100);

    const corner = await resize.boundingBox();
    await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await page.mouse.down();
    await page.mouse.move(corner.x + corner.width / 2 + 80, corner.y + corner.height / 2 + 10, { steps: 6 });
    await page.mouse.up();
    const resized = await geometry();
    assert.ok(resized.width > 96 && resized.width === resized.height * 2);

    // Drag across the left edge. The editor dims the excess without clipping the artwork.
    const box = await outline.boundingBox();
    const boundary = await page.locator(".quest-page-boundary").boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const unit = box.width / resized.width;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(boundary.x + box.width / 2 - 32 * unit, y, { steps: 6 });
    await page.mouse.up();
    const moved = await geometry();
    assert.equal(moved.x, -32);
    assert.equal(await field("x").inputValue(), "-32");
    assert.equal(moved.width, resized.width);
    const layer = page.locator("[data-layer]");
    assert.equal(await layer.getAttribute("clip-path"), null);
    assert.deepEqual(await layer.evaluate(node => {
      const mask = document.getElementById(node.getAttribute("mask").slice(5, -1));
      return Array.from(mask.querySelectorAll("rect"), rect => Number(getComputedStyle(rect).opacity));
    }), [0.35, 1]);
    await page.keyboard.press("Control+z");
    assert.deepEqual(await geometry(), resized);

    // Growing the page reveals the original pixels without changing the stored box.
    await input("x", 125);
    await input("y", 10);
    const overhang = await geometry();
    assert.ok(await layer.getAttribute("mask"));
    await page.locator(".prop details").filter({ hasText: "横向宽页" }).locator("summary").click();
    await page.getByRole("button", { name: "横向宽页 512×200" }).click();
    assert.deepEqual(await geometry(), overhang);
    assert.equal(await layer.getAttribute("mask"), null);
    await page.close();
  }
  {
    const { page, resize, outline, geometry, field } = await setup(true);
    const client = await page.context().newCDPSession(page);
    const touch = (type, touchPoints = []) => client.send("Input.dispatchTouchEvent", { type, touchPoints });
    const zoom = page.locator(".graph-zoom-reset");
    const initialZoom = await zoom.innerText();
    const before = await geometry();
    const corner = await resize.boundingBox();
    const tip = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2, id: 1 };
    assert.ok(await resize.evaluate((handle, point) =>
      handle.contains(document.elementFromPoint(point.x, point.y)), tip), "Resize handle must receive the touch");
    await touch("touchStart", [tip]);
    await touch("touchMove", [{ ...tip, x: tip.x - 25 }]);
    await touch("touchEnd");
    const smaller = await geometry();
    assert.ok(smaller.width < before.width && smaller.width === smaller.height * 2);

    const box = await outline.boundingBox();
    const fingers = fraction => [1, 2].map(id => ({
      x: box.x + box.width * (0.5 + (id === 1 ? -fraction : fraction)), y: box.y + box.height / 2, id,
    }));
    await touch("touchStart", fingers(0.2));
    await touch("touchMove", fingers(0.3));
    await touch("touchMove", fingers(0.4));
    await touch("touchEnd");
    const enlarged = await geometry();
    assert.ok(enlarged.width > smaller.width && enlarged.width === enlarged.height * 2);
    assert.equal(Number(await field("width").inputValue()), enlarged.width);
    assert.equal(await zoom.innerText(), initialZoom);
    await page.keyboard.press("Control+z");
    assert.deepEqual(await geometry(), smaller);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
