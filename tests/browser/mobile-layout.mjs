import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// docs/spec/mobile.md §8.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const open = async (width, height, touch) => {
      const context = await browser.newContext({ locale: "zh-CN", viewport: { width, height }, isMobile: touch, hasTouch: touch });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      await skipStartupDialogs(page);
      await page.goto(`http://127.0.0.1:${port}${base}`);
      await page.locator('[data-quest="ready"] svg').first().waitFor();
      return page;
    };
    const visible = async locator => {
      const box = await locator.boundingBox();
      return Boolean(box && box.width > 40 && box.height > 40);
    };

    // Portrait phone: one-row top bar; preview above two mutually exclusive panels.
    let page = await open(390, 844, true);
    assert.equal(await page.locator(".shell[data-layout]").getAttribute("data-layout"), "portrait");
    assert.ok((await page.locator(".topbar").boundingBox()).height <= 56);
    assert.ok(await visible(page.locator(".canvas-col")));
    assert.ok(await visible(page.locator("#tree-panel")));
    assert.ok(await page.locator("#details-panel").isHidden());
    await page.locator(".phone-tabs button:last-child").tap();
    assert.ok(await visible(page.locator("#details-panel")));
    assert.ok(await page.locator("#tree-panel").isHidden());
    assert.equal(await page.locator(".mobile-panel-tabs").isVisible(), false);
    const menuBox = await page.locator(".main-menu > summary").boundingBox();
    const undo = await page.locator(".topbar > .tool-icon").first().boundingBox();
    assert.ok(menuBox.x + menuBox.width + 8 <= undo.x);
    assert.equal(await page.locator(".main-menu .language-menu").count(), 1);
    await page.getByRole("button", { name: "导出附加包" }).waitFor();
    await page.locator(".main-menu > summary").click();
    await page.locator(".main-menu").getByRole("button", { name: "复制当前项目" }).waitFor();
    await page.locator(".main-menu").getByRole("button", { name: "简易" }).waitFor();
    await page.locator(".main-menu .language-menu").getByRole("button", { name: "网站语言" }).waitFor();
    // The menu sits above the panels below the preview, once it has slid in.
    await page.waitForTimeout(300);
    assert.ok(await page.locator(".main-menu").getByRole("button", { name: "简易" }).evaluate(button => {
      button.scrollIntoView({ block: "center" });
      const rect = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }));
    await page.locator(".main-menu > summary").click();
    assert.equal(await page.locator(".portrait-divider").count(), 0);
    await page.reload();
    await page.locator("#details-panel").waitFor();
    await page.context().close();

    // Landscape keeps the draggable split on the horizontal axis.
    page = await open(844, 390, true);
    assert.equal(await page.locator(".shell[data-layout]").getAttribute("data-layout"), "compact");
    assert.ok((await page.locator(".topbar").boundingBox()).height <= 56);
    const before = (await page.locator(".canvas-col").boundingBox()).width;
    const divider = await page.locator(".portrait-divider-column").boundingBox();
    await page.mouse.move(divider.x + divider.width / 2, divider.y + 80);
    await page.mouse.down();
    await page.mouse.move(divider.x + 145, divider.y + 80, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(w => document.querySelector(".canvas-col").clientWidth > w + 100, before);
    const after = (await page.locator(".canvas-col").boundingBox()).width;
    assert.ok(after > before + 100, `${before} → ${after}`);
    await page.reload();
    await page.locator('[data-quest="ready"] svg').first().waitFor();
    assert.ok(Math.abs((await page.locator(".canvas-col").boundingBox()).width - after) < 4);
    await page.context().close();

    // Wide touch screen: tree and properties are folded drawers with handles.
    page = await open(1280, 800, true);
    assert.equal(await page.locator(".workspace").getAttribute("data-tree"), "drawer");
    assert.equal(await page.locator(".workspace").getAttribute("data-properties"), "drawer");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("#tree-panel").isVisible(), false);
    // Folded drawers must not widen the page (phones zoom out to fit it, leaving a dark strip).
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= visualViewport.width + 1));
    await page.locator(".tree-drawer-handle").click();
    await page.locator("#tree-panel .pack-col").waitFor();
    await page.locator(".properties-drawer-handle").click();
    await page.locator("#details-panel .prop-col").waitFor();
    await page.context().close();

    // Mouse desktop: unchanged three columns.
    page = await open(1500, 980, false);
    assert.equal(await page.locator(".shell[data-layout]").getAttribute("data-layout"), "wide");
    assert.equal(await page.locator(".workspace").getAttribute("data-tree"), null);
    assert.equal(await page.locator(".workspace").getAttribute("data-properties"), "docked");
    assert.ok(await visible(page.locator("#tree-panel .pack-col")));
    assert.ok(await visible(page.locator("#details-panel .prop-col")));
    await page.context().close();
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
