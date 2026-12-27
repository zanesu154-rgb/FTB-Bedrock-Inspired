import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The enchanted item condition: gear, enchantments, levels and summary (docs/spec/enchanted-item-condition.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1500, height: 980 } });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').first().click();
  await page.locator(".entry-toolbar").getByRole("button", { name: "添加条件" }).click();
  if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/ench-menu.png" });
  await page.getByRole("menuitem", { name: /^附魔物品/ }).click();
  const card = page.locator('[data-entry-key^="conditions/"]').last();
  const target = card.locator("[data-enchant-target]");
  await card.waitFor();
  await page.waitForTimeout(400);
  if (!await target.isVisible()) await card.locator("header button, header").first().click();
  const summary = text => card.getByText(text, { exact: true }).first().waitFor();
  await summary("拥有 1 件锋利 I 的任意武器");
  await card.getByLabel(/^锋利/).selectOption("3");
  await summary("拥有 1 件锋利 III 的任意武器");
  // The toolbar shows the same picture as the detail on the canvas: a sword for any weapon.
  assert.match(await page.locator(".entry-toolbar-row").first().locator("button:not(.entry-toolbar-add) img").last().getAttribute("src"), /iron_sword/);
  await card.locator("[data-add-enchant]").click();
  if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/ench-pick.png" });
  assert.equal(await page.locator('[data-pick-enchant="minecraft:sharpness"]').count(), 0);
  await page.locator("[data-enchant-search]").fill("fire asp");
  await page.locator('[data-pick-enchant="minecraft:fire_aspect"]').click();
  await summary("拥有 1 件锋利 III、火焰附加 I 的任意武器");
  await card.locator('[data-enchant-match="any"]').click();
  await summary("拥有 1 件锋利 III 或 火焰附加 I 的任意武器");
  if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/ench.png" });
  await target.selectOption("armor");
  await card.getByText(/锋利不能附在所选的物品上/).waitFor();
  await target.selectOption("item");
  await summary("拥有 1 件锋利 III 或 火焰附加 I 的钻石剑");
  for (const row of ["fire_aspect", "sharpness"]) await card.locator(`[data-enchant="minecraft:${row}"] button`).click();
  await summary("拥有 1 件任意附魔的钻石剑");
  if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/ench-item.png" });
  // An open menu does not hide the edit controls of the detail on the canvas.
  await page.locator('[data-quest="ready"] svg').first().dblclick();
  const detail = page.locator(".detail-editor");
  await detail.locator('[data-detail-add="conditions"]').waitFor();
  await page.locator('.entry-toolbar [data-tour="toolbar-condition"]').click();
  await page.locator(".editor-context-menu").waitFor();
  await page.waitForTimeout(300);
  assert.equal(await detail.locator('[data-detail-add="conditions"]').isVisible(), true);
  if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/ench-plus.png" });
  assert.deepEqual(errors, []);
} finally { await browser.close(); await server.close(); }
