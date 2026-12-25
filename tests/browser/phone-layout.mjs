import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// docs/spec/mobile-touch.md §4, §5.6, §9.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const open = async (width, height, touch) => {
      const context = await browser.newContext({ locale: "zh-CN", viewport: { width, height }, isMobile: touch, hasTouch: touch });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      await skipStartupDialogs(page);
      await page.goto(`http://127.0.0.1:${port}${base}`);
      await page.locator('[data-quest="ready"] svg').first().waitFor();
      return page;
    };
    const page = await open(412, 915, true);
    const cdp = await page.context().newCDPSession(page);
    const bounds = async selector => {
      const box = await page.locator(selector).first().boundingBox();
      assert.ok(box, selector);
      return box;
    };
    const tap = async selector => {
      const box = await bounds(selector);
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const noScroll = async () => assert.equal(await page.evaluate(() => document.scrollingElement.scrollTop), 0);
    const top = await bounds(".topbar");
    assert.ok(top.height <= 32);
    const menu = await bounds(".main-menu > summary");
    const undo = await bounds(".topbar > .tool-icon");
    assert.ok([menu, undo].every(b => b.width >= 32 && b.height >= 32));
    assert.ok(undo.x - menu.x - menu.width >= 8);
    for (const selector of [".issue-dot",".export-icon"]) {
      const box = await bounds(selector);
      assert.ok(box.y >= 0 && box.y + box.height <= top.height && box.x + box.width <= 412, selector);
    }
    await tap(".main-menu > summary");
    await page.locator(".main-menu[open]").waitFor();
    assert.equal(await page.locator(".main-menu .language-menu").count(), 1);
    await page.locator(".language-menu summary").scrollIntoViewIfNeeded();
    await tap(".language-menu summary");
    await page.locator(".language-menu[open] button").first().waitFor();
    await tap(".language-menu summary");
    await tap(".main-menu > summary");
    assert.equal(await page.locator(".portrait-divider").count(), 0);
    const graph = await bounds(".graph-embedded");
    assert.ok(Math.abs(graph.width - 412) < 1);
    assert.ok(Math.abs(graph.height - 412 * 120 / 158) < 2);
    const zoom = page.locator(".canvas-tools > select");
    await zoom.selectOption("book");
    await page.locator(".simulated-screen").waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("tzgq.touchFit")), "book");
    await zoom.selectOption("fit");
    await page.locator(".phone-graph").waitFor();
    await tap(".canvas-tools .proof-tools summary");
    await page.locator(".proof-tools[open]").waitFor();
    await tap(".canvas-tools .proof-tools summary");
    await page.locator(".phone-graph").waitFor();
    await tap(".phone-tabs button:last-child");
    await page.locator("#details-panel").waitFor();
    assert.ok(await page.locator("#tree-panel").isHidden());
    assert.equal(await page.evaluate(() => localStorage.getItem("tzgq.phonePanel")), "detail");
    await page.reload();
    await page.locator("#details-panel").waitFor();
    await tap(".phone-tabs button:first-child");
    await page.locator("#tree-panel").waitFor();
    await tap('[data-quest="ready"]');
    await page.locator('#details-panel [data-tab="quest"]').waitFor();
    const field = page.locator("#details-panel input:visible").first();
    await field.focus();
    await page.setViewportSize({ width: 412, height: 390 });
    await page.locator('.shell[data-phone=portrait][data-keyboard]').waitFor();
    assert.ok(await page.locator(".canvas-content").isHidden());
    await noScroll();
    await page.setViewportSize({ width: 412, height: 915 });
    await page.locator(".canvas-content").waitFor();
    await field.blur();
    await tap(".phone-tabs button:first-child");
    await page.locator('[data-tour=other-page]').first().tap();
    await page.locator("#tree-panel").waitFor();
    await page.waitForFunction(height => document.querySelector(".canvas-content").clientHeight !== height, Math.round(graph.height));
    await noScroll();

    await page.setViewportSize({ width: 915, height: 412 });
    await page.locator(".topbar .canvas-tools").waitFor();
    const tools = await bounds(".canvas-tools");
    assert.equal(tools.y, 0);
    assert.ok(await page.locator(".main-menu .site-links").count());
    const left = await bounds(".canvas-col");
    assert.ok(left.x + left.width < (await bounds("#tree-panel")).x);
    assert.equal(await page.locator(".phone-tabs button").count(), 5);
    const divider = await bounds(".portrait-divider-column");
    await page.mouse.move(divider.x + 3, 200);
    await page.mouse.down();
    await page.mouse.move(divider.x - 50, 200);
    await page.mouse.up();
    await page.waitForFunction(width => document.querySelector(".canvas-col").clientWidth < width - 40, left.width);
    await noScroll();
    for (const [width, height, phone] of [[915,500,"landscape"], [915,501,null], [600,915,"portrait"], [601,915,null]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(value => document.querySelector(".shell").getAttribute("data-phone") === value, phone);
    }
    await page.context().close();

    const tablet = await open(820, 1180, true);
    assert.equal(await tablet.locator(".portrait-divider").count(), 2);
    for (const panel of ["#tree-panel", "#details-panel"]) {
      assert.ok((await tablet.locator(panel).boundingBox()).y > (await tablet.locator(".canvas-col").boundingBox()).y);
    }
    const desktop = await open(1500, 980, false);
    assert.ok(await desktop.locator('.shell[data-layout=wide]').isVisible());
    await desktop.setViewportSize({ width: 915, height: 412 });
    assert.equal(await desktop.locator(".phone-tabs").count(), 0);
  } finally { await browser.close(); }
} finally { await server.close(); }
