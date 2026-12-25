import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// Spec §4.8: the properties panel can be a drawer that opens on demand and folds away again.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1500, height: 980 } });
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => localStorage.setItem("tzgq.propertiesDrawerPinned", "true"));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${port}${base}`);
    const node = page.locator('[data-quest="ready"] svg').first();
    await node.waitFor();
    const workspace = page.locator(".workspace");
    const panel = page.locator("#details-panel");
    await page.locator(".main-menu > summary").click();
    await page.getByRole("button", { name: "抽屉" }).click();
    await page.locator(".main-menu > summary").click();
    assert.equal(await workspace.getAttribute("data-drawer-open"), "false");
    await page.waitForTimeout(300);
    assert.equal(await panel.isVisible(), false);

    const handle = page.locator(".properties-drawer-handle");
    await handle.click();
    await panel.locator(".prop-col").waitFor();
    assert.equal(await workspace.getAttribute("data-drawer-open"), "true");
    assert.equal(await panel.locator(".drawer-tools").count(), 0);
    const tabs = await panel.locator(".prop-tabs").boundingBox();
    assert.ok(Math.abs(tabs.y - (await panel.boundingBox()).y) < 3);
    await handle.click();
    assert.equal(await workspace.getAttribute("data-drawer-open"), "false");
    await handle.click();
    await page.keyboard.press("Escape");
    assert.equal(await workspace.getAttribute("data-drawer-open"), "false");

    // "在属性面板中打开" from the detail's edit menu opens the drawer and closes the detail.
    await node.dblclick();
    await page.locator(".detail-edit-menu").click();
    await page.getByRole("button", { name: "在属性面板中打开" }).click();
    await page.locator(".detail-editor").waitFor({ state: "hidden" });
    assert.equal(await workspace.getAttribute("data-drawer-open"), "true");

    await page.mouse.click(700, 500);
    assert.equal(await workspace.getAttribute("data-drawer-open"), "false");

    // The mode is remembered; switching back restores the fixed column.
    await page.reload();
    await node.waitFor();
    assert.equal(await workspace.getAttribute("data-properties"), "drawer");
    await page.locator(".main-menu > summary").click();
    await page.getByRole("button", { name: "固定栏" }).click();
    assert.equal(await panel.locator(".prop-col").isVisible(), true);
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
