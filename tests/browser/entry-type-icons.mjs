import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const output = process.env.TZGQ_SCREENSHOTS_DIR || "tests/browser/screenshots";
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 920 }, colorScheme: "dark", deviceScaleFactor: 2 });
  const verifyIcons = async (region, count) => {
    const icons = region.locator(".entry-type-icon img");
    await icons.last().waitFor();
    assert.equal(await icons.count(), count);
    assert.doesNotMatch(await region.innerText(), /[▣⚔◈♧✓✦]/u);
    await icons.evaluateAll(images => Promise.all(images.map(async image => {
      await image.decode();
      if (getComputedStyle(image).imageRendering !== "pixelated") throw Error("Expected pixelated icons");
    })));
  };
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').click();
  const toolbar = page.locator(".entry-toolbar");
  const dialog = page.getByRole("menu");
  await toolbar.getByRole("button", { name: "添加条件" }).click();
  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, colorScheme);
    await verifyIcons(dialog, 11);
    await dialog.screenshot({ path: join(output, `entry-types-${colorScheme}.png`), animations: "disabled" });
  }
  await page.keyboard.press("Escape");
  await toolbar.getByRole("button", { name: "添加奖励" }).click();
  await verifyIcons(dialog, 4);
  await dialog.getByRole("menuitem", { name: /^经验/ }).click();
  await page.getByRole("dialog", { name: "经验" }).getByRole("button", { name: "确认" }).click();
  const experience = toolbar.locator(".entry-toolbar-row").nth(1).getByRole("button", { name: /经验/ }).first();
  await experience.locator('img[src$="experience_bottle.png"]').waitFor();
  await experience.click();
  await page.locator('[data-entry-key^="rewards/"] header img[src$="experience_bottle.png"]').first().waitFor();
  const stage = await page.locator(".quest-map-stage").boundingBox();
  await page.mouse.click(stage.x + stage.width * 0.78, stage.y + stage.height * 0.3, { button: "right" });
  const menu = page.getByRole("menu");
  await menu.getByRole("menuitem", { name: "新建任务" }).click();
  await verifyIcons(menu, 11);
  const menuImage = await menu.locator(".entry-type-icon img").first().boundingBox();
  assert.ok(Math.abs(menuImage.width - 16) < 1);
  await page.keyboard.press("Escape");
  await page.route("**/realms_slot_check.png", route => route.abort());
  await page.reload();
  await page.locator('[data-quest="ready"] svg').click();
  await toolbar.getByRole("button", { name: "添加条件" }).click();
  const check = dialog.getByRole("menuitem", { name: /^手动勾选/ }).locator(".entry-type-icon");
  await check.getByText("✓", { exact: true }).waitFor();
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
