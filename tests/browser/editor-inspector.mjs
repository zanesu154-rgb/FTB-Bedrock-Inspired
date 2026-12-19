import { checkIconCells } from "./helpers/icon-cell.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const dir = "tests/browser/screenshots";
await mkdir(dir, { recursive: true });

async function check(width) {
  const phone = width < 500;
  const height = phone ? 800 : 960;
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width, height }, isMobile: phone, hasTouch: phone });
  page.setDefaultTimeout(12000);
  await skipStartupDialogs(page);
  await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
  await page.goto(url);
  const node = page.locator('[data-quest="supplies"] svg').first();
  const press = el => phone ? el.tap() : el.click();
  await press(node);
  await page.locator(".inspector-heading").waitFor();
  const tab = page.locator(".prop-tabs").getByRole("button", { name: "外观", exact: true });
  await press(tab);
  await page.locator(".icon-assets").getByText("图标素材").waitFor();
  assert.equal(await page.locator(".icon-assets input[type=file]").count(), 3);
  assert.ok(await tab.evaluate(el => getComputedStyle(el).boxShadow.includes("inset")));
  await page.getByRole("combobox", { name: "皮肤", exact: true }).waitFor();
  await press(page.locator(".prop-tabs button").first());
  const row = page.locator(".entry-toolbar-row").first();
  await press(row.locator("button").first());
  await page.locator(".inspector-quest .entry-card").first().waitFor();
  const capture = async kind => {
    if (phone && width !== 390) return;
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.waitForFunction(mode => document.documentElement.dataset.theme === mode, colorScheme);
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(0, 0);
      await page.screenshot({ path: `${dir}/inspector-${phone ? "phone" : "desktop"}-${kind}-${colorScheme}.png`, animations: "disabled" });
    }
  };
  await page.locator(".prop").evaluate(el => el.scrollTop = 0);
  await capture("panel");
  const toggle = page.locator(".inspector-quest").getByRole("switch", { name: "可选任务" });
  const initial = await toggle.isChecked();
  await toggle.focus();
  await page.keyboard.press("Space");
  assert.equal(await toggle.isChecked(), !initial);
  await page.keyboard.press("Space");
  assert.equal(await toggle.isChecked(), initial);
  if (phone) {
    const session = await page.context().newCDPSession(page);
    const box = await node.boundingBox();
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{x:box.x+box.width/2, y:box.y+box.height/2}] });
    const open = page.getByRole("menuitem", { name: "打开详情" });
    await open.waitFor();
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await open.tap();
  } else await node.dblclick();
  const detail = page.locator(".detail-editor");
  const plus = detail.locator(".detail-add").first();
  await plus.locator("img").waitFor();
  assert.match(await plus.locator("img").getAttribute("src"), /skin\/ui\/detail_plus.png$/);
  if (phone) assert.ok(await plus.evaluate(el => parseFloat(getComputedStyle(el, "::before").top) < 0));
  else {
    await plus.hover();
    assert.ok(await plus.evaluate(el => getComputedStyle(el).filter === "brightness(1.2)" && getComputedStyle(el).outlineStyle === "solid"));
  }
  const dialog = page.locator(".detail-popover");
  for (const kind of ["entry", "menu"]) {
    await press(detail.locator(kind === "entry" ? "[data-detail-entry]" : ".detail-edit-menu").first());
    await dialog.waitFor();
    if (kind === "entry") {
      await dialog.locator(".entry-card").first().waitFor();
      if (!phone || width === 390) await checkIconCells(page, dialog.locator(".entry-card .resource-art"));
    }
    else {
      assert.equal(await dialog.getByRole("switch").count(), 4);
      const icons = root => root.locator(".switch-row img").evaluateAll(images => images.map(img => img.src));
      const paths = await icons(dialog);
      assert.equal(paths.length, 2);
      assert.deepEqual(paths, await icons(page.locator(".inspector-quest")));
    }
    if (phone) {
      const box = await dialog.boundingBox();
      assert.ok(box.x === 0 && box.width === width && box.height <= height * .7 + 1 && Math.abs(box.y + box.height - height) <= 1, JSON.stringify(box));
      assert.ok(await dialog.evaluate(el => {
        el.scrollTop = el.scrollHeight;
        return el.scrollWidth === el.clientWidth && (el.scrollHeight <= el.clientHeight || el.scrollTop > 0);
      }));
      const close = dialog.getByRole("button", { name: "关闭", exact: true });
      assert.ok((await close.boundingBox()).y >= box.y);
      await dialog.evaluate(el => el.scrollTop = 0);
      await capture(kind);
      await close.tap();
    } else {
      assert.equal(await dialog.getAttribute("data-sheet"), null);
      await capture(kind);
      await page.keyboard.press("Escape");
    }
    await dialog.waitFor({ state: "hidden" });
    assert.ok(await detail.isVisible());
  }
  await page.close();
}
try {
  for (const width of [360, 390, 412, 1440]) await check(width);
} finally {
  await browser.close();
  await server.close();
}
