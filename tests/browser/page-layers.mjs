import { skipStartupDialogs } from "./helpers/startup.mjs";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { encode, decode } from "fast-png";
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
  const artwork = (front) => {
    const data = new Uint8Array(160 * 96 * 4);
    for (let y = 0; y < 96; y++) for (let x = 0; x < 160; x++) {
      if (x < 6 || y < 6 || x > 153 || y > 89) continue;
      if (!front) data.set([35, 102, 157, 255], (y*160+x)*4);
      else if (Math.abs(x-80)+Math.abs(y-48) < 34) data.set([250, 187, 52, 255], (y*160+x)*4);
    }
    return Buffer.from(encode({ width: 160, height: 96, data, channels: 4 }));
  };
  for (const [i, name] of ["sky.png", "diamond.png"].entries()) {
    await picker.setInputFiles({ name, mimeType: "image/png", buffer: artwork(i) });
    await panel.getByText(name, { exact: false }).first().waitFor({ state: "attached" });
    await page.waitForFunction(n => document.querySelectorAll('.quest-map-svg image[href^="blob:"]').length >= n, i+1);
  }
  await panel.locator('input[type="checkbox"]').nth(1).check();
  const field = key => panel.locator(`[data-layer-field="${key}"]`);
  const setField = async (key, value) => {
    await field(key).fill(String(value));
    await field(key).press("Enter");
  };
  const readFields = async (...keys) => Promise.all(keys.map(async key => Number(await field(key).inputValue())));
  assert.equal(await panel.locator("[data-layer-source]").getAttribute("data-layer-source"), "page");
  const initial = await readFields("x", "y");
  assert.deepEqual(await readFields("scale", "width", "height"), [100, 160, 96]);
  await setField("x", -12.5);
  await setField("scale", 125);
  assert.deepEqual(await readFields("x", "width", "height"), [-12.5, 200, 120]);
  await setField("height", 48);
  assert.deepEqual(await readFields("width", "scale"), [80, 50]);
  await setField("width", 240);
  assert.deepEqual(await readFields("height", "scale"), [144, 150]);
  await setField("scale", 0);
  assert.deepEqual(await readFields("width", "height", "scale"), [240, 144, 150]);
  const aspect = panel.locator('input[type="checkbox"]').nth(2);
  await aspect.uncheck();
  await setField("height", 120);
  assert.deepEqual(await readFields("width", "height"), [240, 120]);
  await panel.locator("[data-layer-reset-size]").click();
  assert.deepEqual(await readFields("x", "y", "width", "height", "scale"), [-12.5, initial[1], 160, 96, 100]);
  await aspect.check();
  await setField("x", initial[0]);
  await panel.getByRole("button", { name: "解锁调整" }).click();
  const handles = page.locator(".background-handles");
  const imageNode = page.locator("[data-layer] image").last();
  const start = await imageNode.getAttribute("x");
  const drag = async (target, cancel = false) => {
    const box = await target.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x+52, y+24, { steps: 6 });
    if (cancel) await page.keyboard.press("Escape");
    await page.mouse.up();
  };
  await drag(handles, true);
  assert.equal(await imageNode.getAttribute("x"), start);
  await drag(handles);
  const moved = await imageNode.getAttribute("x");
  assert.notEqual(moved, start);
  assert.equal(Number(moved) % 16, 0);
  await page.keyboard.press("Control+z");
  assert.equal(await imageNode.getAttribute("x"), start);
  await drag(page.locator("[data-layer-resize]"));
  const size = await imageNode.evaluate(el => [Number(el.getAttribute("width")), Number(el.getAttribute("height"))]);
  assert.ok(size[0] > 160);
  assert.ok(Math.abs(size[0] / size[1] - 160 / 96) < 1e-6);
  await page.keyboard.press("Control+z");
  assert.equal(await imageNode.getAttribute("width"), "160");
  await panel.getByRole("button", { name: "锁定背景" }).click();
  await panel.scrollIntoViewIfNeeded();
  if (process.env.SHOT) await page.screenshot({ path: "/tmp/171.png" });
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  const layers = page.locator('[data-ui-control^="custom_bg_"]');
  await layers.nth(1).waitFor();
  assert.equal(await layers.count(), 2);
  const a = await layers.first().boundingBox();
  const b = await layers.last().boundingBox();
  assert.deepEqual(a,b);
  assert.equal(await layers.last().evaluate(el => getComputedStyle(el).pointerEvents), "none");
  await page.waitForFunction(() => Array.from(document.images).every(i => i.complete));
  if (process.env.SHOT) await page.screenshot({ path: "/tmp/view171.png" });
  const image = decode(await page.screenshot());
  const pixel = x => {
    const offset = image.channels * (Math.floor(a.y + a.height/2)*image.width + Math.floor(a.x + a.width*x));
    return [...image.data.slice(offset,offset+3)];
  };
  assert.deepEqual(pixel(0.5), [250,187,52]);
  assert.deepEqual(pixel(0.12), [35,102,157]);
  assert.notDeepEqual(pixel(0.01), [35,102,157]);
  // A fixed sticker must not move with the page or extend its scroll range.
  for (const kind of ["desktop", "phone"]) {
    const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
    backup.bookTarget = { kind };
    backup.config.schemaVersion = 2;
    backup.backupVersion = backup.editorSchemaVersion = 3;
    backup.skinId = "btb";
    const layout = backup.config.campaigns[0].chapters[0].pages[0];
    backup.view.pageId = layout.id;
    layout.height = 500;
    layout.width = 350;
    const layer = { visible: true, aboveGraph: false, fit: "original", opacity: 1, scroll: "scroll",
      placement: { x: 0, y: 15, width: 160, height: 96 }, assetId: "sky" };
    layout.backgroundLayers = [
      { ...layer, id: "bottom" },
      ...Array.from({ length: 7 }, (_, i) => ({
        ...layer, id: "strip" + i, scroll: i % 2 ? "fixed" : "scroll", fit: "stretch",
        opacity: 0.8, placement: { x: i * 48 - 12, y: 0, width: 50, height: 210 },
      })),
      { ...layer, id: "pin", scroll: "fixed", assetId: "diamond" },
      { ...layer, id: "top", aboveGraph: true, placement: { ...layer.placement, y: 490 } },
    ];
    backup.blobs.push(...["sky","diamond"].map((id,i) => ({
      logicalId: "bg:" + id, type: "image/png", base64: artwork(i).toString("base64"),
    })));
    await page.locator(".main-menu > summary").click();
    await page.getByRole("button", { name: "导入备份" }).click();
    const dialog = page.getByRole("dialog", { name: "导入备份" });
    await dialog.locator("input[type=file]").setInputFiles({
      name: "layers.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
    });
    await dialog.getByRole("button", { name: "导入", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    const port = page.locator(".tzgq-canvas .graph-port");
    const pin = port.locator('[data-ui-control="custom_bg_pin"]');
    const bottom = port.locator('[data-ui-control="custom_bg_bottom"]');
    await pin.waitFor();
    assert.equal(await port.locator('[data-ui-control^="custom_bg_"]').count(), 10);
    assert.equal(await port.locator('[data-ui-control="custom_bg_top"]').evaluate(el => el.style.height), "10px");
    if (process.env.SHOT) await page.screenshot({ path: `/tmp/ten-${kind}.png` });
    const before = await pin.boundingBox();
    const moving = await bottom.boundingBox();
    assert.equal(await port.evaluate(el => el.scrollHeight), 500);
    await port.evaluate(el => { el.scrollTop = 60; });
    await page.waitForFunction(() => document.querySelector(".tzgq-canvas .graph-port")?.scrollTop === 60);
    assert.deepEqual(await pin.boundingBox(), before);
    assert.ok((await bottom.boundingBox()).y < moving.y);
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
