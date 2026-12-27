import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// A transparent canvas: the slider, the landscape behind the preview and the warning (docs/spec/glass-canvas.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const shot = async name => { if (process.env.BOARD_SHOTS) { await page.mouse.move(2, 2); await page.screenshot({ path: `${process.env.BOARD_SHOTS}/glass-${name}.png` }); } };
  await page.getByRole("button", { name: "外观", exact: true }).click();
  const slider = page.locator("[data-glass]");
  const set = async value => { await slider.fill(String(value)); await slider.press("Shift"); };
  const shell = page.locator(".package-viewport:not([inert]) .package-shell");
  const shade = shell.locator('[data-ui-control="canvas_shade"]');
  const opacity = async value => {
    await shade.evaluate((node, value) => new Promise((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        const now = Number(getComputedStyle(document.querySelector('.package-viewport:not([inert]) [data-ui-control="canvas_shade"]') ?? node).opacity);
        if (Math.abs(now - value) < 0.001) resolve(); else if (Date.now() - started > 12000) reject(Error(`opacity ${now}, not ${value}`)); else setTimeout(check, 50);
      };
      check();
    }), value);
  };
  assert.equal(await slider.inputValue(), "0");
  assert.equal(await page.locator("[data-glass-time]").count(), 0);
  assert.equal(await page.locator(".glass-scene").count(), 0);
  await set(50);
  await opacity(0.4);
  const scenery = () => page.locator(".package-viewport:not([inert]) .package-scaled").evaluate(node => getComputedStyle(node).backgroundImage);
  assert.match(await scenery(), /day/);
  await shot("edit");
  await page.locator('[data-glass-time="night"]').click();
  assert.match(await scenery(), /night/);
  await page.locator('[data-glass-time="day"]').click();

  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await shell.locator('[data-preview-quest="ready"]').waitFor();
  await opacity(0.4);
  await shot("player");
  // The default book keeps the 8 units around it that the game leaves, and the landscape fills them.
  const [screen, book] = await Promise.all([page.locator(".package-viewport:not([inert]) .package-scaled").boundingBox(), shell.boundingBox()]);
  assert.ok(book.x - screen.x > 4 && book.y - screen.y > 4);
  // The game stays in view once the book is closed.
  await shell.getByRole("button", { name: "关闭", exact: true }).click();
  const outside = page.locator(".closed-scene");
  const reopen = outside.getByRole("button", { name: "重新打开任务书" });
  await reopen.waitFor();
  const left = await outside.boundingBox();
  assert.ok(Math.abs(left.width - screen.width) < 1 && Math.abs(left.height - screen.height) < 1);
  assert.match(await outside.evaluate(node => getComputedStyle(node).backgroundImage), /day/);
  await shot("closed");
  await reopen.click();
  await shell.locator('[data-preview-quest="ready"]').waitFor();
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("btb");
  await shell.locator('[data-ui-control="btb_drawer_toggle"]').waitFor();
  await opacity(0.5);
  await shell.locator('[data-ui-control="shell"][data-texture="textures/tzgq/btb_glass_shell"]').waitFor();
  await shot("btb");
  await shell.locator('[data-preview-quest="ready"]').click();
  await page.waitForTimeout(500);
  await shot("btb-detail");
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
  await slider.waitFor({ state: "detached" });
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".glass-scene").count(), 0);
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("adrift");
  await slider.waitFor();
  assert.equal(await slider.inputValue(), "50", "The journal keeps the setting for the other skins.");
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  assert.equal(await slider.inputValue(), "0", "One drag is one step to undo.");
  assert.deepEqual(errors, []);
} finally { await browser.close(); await server.close(); }
