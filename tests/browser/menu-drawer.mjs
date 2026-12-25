import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// docs/spec/menu-drawer.md §8.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = async (page, name) => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/${name}.png` }); };
try {
  const open = async (width, height, touch) => {
    const context = await browser.newContext({ locale: "zh-CN", viewport: { width, height }, isMobile: touch, hasTouch: touch });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator('[data-quest="ready"] svg').first().waitFor();
    const menu = page.locator(".main-menu"), button = menu.locator(":scope > summary"), drawer = page.locator(".main-drawer");
    const state = async value => {
      await page.waitForFunction(value => document.querySelector(".main-menu").open === value, value);
      await page.waitForTimeout(250);
    };
    return { page, menu, button, drawer, state };
  };

  {
    const { page, button, drawer, state } = await open(390, 844, true);
    await button.tap();
    await state(true);
    await shot(page, "menu-phone");
    const box = await drawer.boundingBox(), bar = await page.locator(".topbar").boundingBox();
    assert.ok(box.x === 0 && box.width <= 300, JSON.stringify(box));
    assert.ok(Math.abs(box.y - bar.y - bar.height) < 1 && Math.abs(box.y + box.height - 844) < 1);
    const low = await drawer.evaluate(element => [...element.querySelectorAll("button:not(.segments button), summary, label.tree-btn")]
      .filter(row => row.offsetHeight && row.offsetHeight < 40).map(row => row.textContent + row.offsetHeight));
    assert.deepEqual(low, []);
    assert.ok(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth));
    assert.equal(await page.evaluate(() => document.activeElement.className || document.activeElement.tagName), "main-drawer");
    await button.tap();
    await state(false);
    // The tap that closes the drawer does nothing to the page under it.
    const selected = () => page.locator("[data-quest][aria-pressed=true], [data-quest][data-selected]").count();
    const before = await selected();
    await button.tap();
    await state(true);
    await page.touchscreen.tap(360, 200);
    await state(false);
    assert.equal(await selected(), before);
    assert.ok(await button.evaluate(element => element === document.activeElement));
    await button.tap();
    await state(true);
    await page.keyboard.press("Escape");
    await state(false);
    assert.equal(await drawer.isVisible(), false);
    await button.tap();
    await drawer.getByRole("button", { name: "简易", exact: true }).tap();
    await state(true);
    await drawer.locator("[data-tour=site-language] > summary").tap();
    await shot(page, "menu-phone-language");
    await drawer.getByRole("button", { name: "新建", exact: true }).tap();
    await state(false);
    await page.locator("dialog[open]").waitFor();
    await page.context().close();
  }
  {
    const { page, button, drawer, state } = await open(844, 390, true);
    await button.tap();
    await state(true);
    await drawer.evaluate(element => element.scrollTo(0, element.scrollHeight));
    await shot(page, "menu-landscape");
    const last = await drawer.locator(".site-links button").last().boundingBox();
    assert.ok(last.y + last.height <= 390);
    await page.context().close();
  }
  {
    const { page, button, drawer, state } = await open(1500, 980, false);
    for (let i = 0; i < 7; i++) {
      await button.click();
      await drawer.getByRole("button", { name: "新建", exact: true }).click();
      await page.locator("[data-tour=create-name]").fill("项目" + i);
      await page.locator("[data-tour=create-submit]").click();
      await page.locator("dialog[open]").waitFor({ state: "detached" });
      await page.waitForFunction(name => document.querySelector(".project-current-name").textContent === name, "项目" + i);
    }
    await page.waitForTimeout(600);
    const canvas = await page.locator(".canvas-col").boundingBox();
    await button.click();
    await state(true);
    await shot(page, "menu-desktop");
    const box = await drawer.boundingBox(), tree = await page.locator("#tree-panel .pack-col, .workspace > .pack-col").first().boundingBox();
    assert.ok(Math.abs(box.x - tree.x) < 1 && Math.abs(box.width - tree.width) <= 1, JSON.stringify([box, tree]));
    assert.deepEqual(await page.locator(".canvas-col").boundingBox(), canvas);
    const rows = drawer.locator(".project-list-row");
    assert.equal(await rows.count(), 5);
    assert.match(await rows.first().textContent(), /✓ 项目6/);
    await drawer.getByRole("button", { name: /全部项目（8）/ }).click();
    assert.equal(await rows.count(), 8);
    assert.equal(await drawer.locator(".language-menu, .site-links").count(), 0);
    // A click on the page counts as usual and closes the drawer.
    await page.getByRole("button", { name: "高级", exact: true }).click();
    await state(false);
    assert.equal(await page.getByRole("button", { name: "高级", exact: true }).getAttribute("aria-pressed"), "true");
    await page.context().close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
