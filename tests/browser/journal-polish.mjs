import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1600, height: 980 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(15000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const button = name => page.getByRole("button", { name, exact: true });
  const canvas = page.locator(".graph-embedded");
  await canvas.locator('[data-quest="ready"]').waitFor();
  await button("外观").click();
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
  await canvas.locator("[data-journal-node]").first().waitFor();
  await canvas.locator('[data-quest="supplies"]').dblclick();
  const book = page.locator(".package-viewport:not([inert]) .journal-book");
  await book.waitFor();
  await book.locator('[data-journal-quest="supplies"][aria-pressed="true"]').waitFor();
  await book.locator('[data-journal-detail="supplies"]').waitFor();
  const fields = book.locator('[data-detail-editor="supplies"]');
  await fields.waitFor();
  const same = (a, b) => {
    for (const key of ["x", "y", "width", "height"]) assert.ok(Math.abs(a[key]-b[key]) <= 1, JSON.stringify({a,b}));
  };
  assert.equal(await book.locator("[data-journal-filter]:disabled").count(), 3);
  for (const selector of [".journal-heading-title", ".journal-description"]) {
    const area = fields.locator(selector);
    const before = await area.boundingBox();
    await area.locator("button").click();
    const input = area.locator(".detail-inline");
    same(before, await input.boundingBox());
    assert.deepEqual(await input.evaluate(el => {
      const css = getComputedStyle(el);
      return [css.fontSize, css.lineHeight, css.padding, css.borderRadius, css.boxShadow];
    }), ["8px", "10px", "0px", "0px", "none"]);
    const value = selector.endsWith("title") ? "准备物资" : "收集橡木木板，为接下来的冒险做好准备。";
    await input.fill(value);
    await book.locator('[data-journal-quest="ready"]').click();
    await book.locator('[data-detail-editor="ready"]').waitFor();
    await book.locator('[data-journal-quest="supplies"]').click();
    await area.filter({hasText: value}).waitFor();
  }
  for (const [group, type] of [["conditions","checkmark"], ["rewards","choice"]]) {
    const entries = fields.locator('[data-detail-entry^="' + group + '/"]');
    const count = await entries.count();
    const plus = fields.locator('[data-detail-add="' + group + '"]');
    const condition = group === "conditions";
    const last = await fields.locator(condition ? ".journal-condition .journal-slot" : ".journal-rewards .journal-slot").last().boundingBox();
    const box = await plus.boundingBox();
    const unit = last.width / 18;
    same(box, { ...last, x: last.x + (condition ? 0 : 22 * unit), y: last.y + (condition ? 23 * unit : 0) });
    await plus.click();
    await page.locator('.editor-context-menu [data-tour="detail-' + type + '"]').click();
    await entries.nth(count).waitFor();
    assert.equal(await entries.count(),count+1);
    await page.keyboard.press("Escape");
  }
  const capture = async name => {
    await page.waitForTimeout(450);
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+"/"+name+".png"});
    const { width } = await book.boundingBox();
    const devicePixels = width * 2 / 320;
    assert.ok(Math.abs(devicePixels - Math.round(devicePixels)) < 0.01, name);
    return book.boundingBox();
  };
  const desktop = await capture("desktop-edit");
  await page.setViewportSize({width:390,height:844});
  const phone = await capture("phone-edit");
  await button("玩家视角").click();
  await book.locator(".journal-buttons").waitFor();
  assert.equal(await book.locator(".detail-add").count(),0);
  const phonePlayer = await capture("phone-player");
  await page.setViewportSize({width:1600,height:980});
  same(desktop,await capture("desktop-player"));
  same(phone,phonePlayer);
  // At a game's real proportions the book has a fractional scale, but every circle keeps the same whole pixels.
  await page.locator(".proof-tools summary").click();
  await page.waitForTimeout(450);
  const circles = await book.locator(".journal-state").evaluateAll(images => images.map(image => {
    const box = image.getBoundingClientRect();
    return { left: box.left * devicePixelRatio, top: box.top * devicePixelRatio, size: box.width * devicePixelRatio };
  }));
  const { width: scaled } = await book.boundingBox();
  assert.ok(Math.abs(scaled * 2 / 320 - Math.round(scaled * 2 / 320)) > 0.01, "the scale should be fractional here");
  assert.ok(circles.length > 2);
  for (const { left, top, size } of circles) {
    assert.ok(Math.abs(size - circles[0].size) < 0.05 && Math.abs(size / 9 - Math.round(size / 9)) < 0.01, String(size));
    for (const edge of [left, top]) assert.ok(Math.abs(edge - Math.round(edge)) < 0.05, String(edge));
  }
} finally {
  await browser.close();
  await server.close();
}
