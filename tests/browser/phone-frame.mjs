import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// Phone editor frame selection and keyboard stability.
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
    const canvas = page.locator(".canvas-content");
    const zoom = page.locator(".canvas-tools > select");
    const toolbar = page.locator(".canvas-tools");
    const player = page.locator('[data-tour="player-toggle"]');
    const edit = page.locator(".canvas-tools .segments button").first();
    const proof = page.locator(".proof-tools summary");
    const height = async () => (await canvas.boundingBox()).height;
    const checkTools = async () => {
      const metrics = await toolbar.evaluate(el => [el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight]);
      assert.equal(metrics[3], 32);
      assert.equal(metrics[2], metrics[3]);
      assert.match(await toolbar.locator(".locale-picker option:checked").innerText(), /^[A-Z]{2}$/);
      assert.ok(metrics[0] <= metrics[1], metrics.join(", "));
    };
    const initial = await height();
    assert.ok(Math.abs(initial - 412 * 120 / 158) < 2);
    for (const lang of ["zh-CN", "en-US"]) {
      await page.locator(".compact-menu > summary").tap();
      await page.locator(".language-menu summary").tap();
      await page.locator(`.language-menu [lang="${lang}"]`).tap();
      await checkTools();
      assert.equal(await zoom.inputValue(), "fit");
      const multi = toolbar.locator(".touch-multi");
      assert.ok(await multi.getAttribute("aria-label"));
      assert.equal(await multi.innerText(), "");
      await multi.tap();
      assert.equal(await multi.getAttribute("aria-pressed"), "true");
      await multi.tap();
      await player.tap();
      await page.locator(".simulated-screen").waitFor();
      await checkTools();
      assert.equal(await zoom.inputValue(), "book");
      const bookHeight = await height();
      assert.ok(bookHeight < initial);
      await edit.tap();
      await page.locator(".phone-graph").waitFor();
      assert.equal(await height(), initial);
      await zoom.selectOption("book");
      assert.equal(await height(), bookHeight);
      await zoom.selectOption("fit");
      await proof.tap();
      await page.locator(".proof-tools[open]").waitFor();
      // The native details attribute changes before React handles toggle.
      await page.locator(".simulation-controls").waitFor();
      assert.equal(await height(), initial);
      assert.equal(await zoom.inputValue(), "book");
      assert.equal(await page.locator(".tree-drawer-handle, .properties-drawer-handle").count(), 0);
      await page.locator(".simulation-controls select").first().selectOption("phone");
      await page.waitForFunction(() => {
        const frame = document.querySelector(".package-scaled")?.getBoundingClientRect();
        const area = document.querySelector(".canvas-content").getBoundingClientRect();
        return frame && Math.min(Math.abs(frame.height - area.height), Math.abs(frame.width - area.width)) < 2 && frame.width <= area.width + 1 && frame.height <= area.height + 1;
      });
      await page.locator(".simulation-controls select").first().selectOption("1920x1080");
      await page.locator(".simulation-controls select").last().selectOption("auto");
      await proof.tap();
      await page.locator(".simulation-controls").waitFor({state: "detached"});
      await page.locator(".phone-graph").waitFor();
      assert.equal(await height(), initial);
    }
    const node = page.locator('[data-quest="ready"] svg').first();
    const session = await page.context().newCDPSession(page);
    const hold = async (target) => {
      const { x, y, width, height } = await target.boundingBox();
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
      if (target === node) await page.locator(".editor-context-menu").waitFor();
      else await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => window.getSelection().toString()), "");
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const reset = page.locator(".graph-zoom-reset");
    assert.equal(await reset.evaluate(el => getComputedStyle(el).userSelect), "none");
    await hold(reset);
    await hold(node);
    await page.locator(".editor-context-menu").waitFor();
    await page.keyboard.press("Escape");
    const openDetail = async () => {
      await hold(node);
      await page.getByRole("menuitem", { name: "Open details" }).tap();
      await page.locator(".detail-editor").waitFor();
    };
    await openDetail();
    const description = page.getByRole("button", {name: "Edit description", exact: true});
    await description.tap();
    const field = page.locator(".detail-inline-description");
    await field.waitFor();
    const original = await field.elementHandle();
    const scene = await page.locator(".package-shell").elementHandle();
    await page.setViewportSize({ width: 412, height: 390 });
    await page.waitForFunction(() => document.querySelector(".shell").clientHeight === 390);
    assert.ok(await original.evaluate(el => el === document.activeElement));
    await field.fill("Keep this description");
    assert.equal(await field.evaluate(el => getComputedStyle(el).userSelect), "text");
    await field.selectText();
    assert.equal(await page.evaluate(() => window.getSelection().toString()), "Keep this description");
    await page.waitForFunction(() => {
      const input = document.querySelector(".detail-inline-description")?.getBoundingClientRect();
      const port = document.querySelector(".package-viewport").getBoundingClientRect();
      return input && input.bottom <= port.bottom + 1 && input.top >= port.top - 1;
    });
    assert.ok(await scene.evaluate(el => el.isConnected));
    assert.ok(await original.evaluate(el => el === document.activeElement));
    assert.ok(await canvas.isVisible());
    assert.equal(await page.locator("[data-keyboard]").count(), 0);
    await page.setViewportSize({ width: 412, height: 915 });
    await field.blur();
    await page.locator('.compact-menu [data-save="saved"]').waitFor({ state: "attached" });
    await page.reload();
    await node.waitFor();
    await openDetail();
    await description.waitFor();
    await description.tap();
    assert.equal(await field.inputValue(), "Keep this description");
  } catch (error) {
    if (process.env.GITHUB_ACTIONS) {
      console.error("::error file=tests/browser/phone-frame.mjs::" + String(error.stack).slice(0, 900).replaceAll("\n", "%0A"));
    }
    throw error;
  } finally { await browser.close(); }
} finally { await server.close(); }
