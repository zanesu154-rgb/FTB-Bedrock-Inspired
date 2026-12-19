import { checkIconCells } from "./helpers/icon-cell.mjs";
import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').click();
  const toolbar = page.locator(".entry-toolbar");
  const card = page.locator('[data-tour="last-reward"]:visible').last();
  const bundle = card.locator(".bundle-fields");
  const rows = bundle.locator("[data-bundle-row]");
  const icon = bundle.getByRole("textbox", { name: "图标", exact: true });
  async function add(label) {
    await toolbar.getByRole("button", { name: "添加奖励" }).click();
    const menu = page.getByRole("menu");
    assert.equal(await menu.getByRole("menuitem", { name: "物品组" }).count(), 0);
    await menu.getByRole("menuitem", { name: label, exact: true }).click();
    await card.locator("select:has(option[value=bundle])").first().selectOption("bundle");
    await bundle.waitFor();
    assert.equal(await rows.count(), 2);
    assert.equal(await icon.inputValue(), "");
  }
  async function item(index, id, count) {
    await rows.nth(index).locator(".resource-trigger").click();
    const dialog = page.getByRole("dialog", { name: /选择资源/ });
    await dialog.locator('[data-tour="resource-search"]').fill(id);
    await dialog.locator(`[data-tour="pick-${id}"]`).click();
    if (!index) await checkIconCells(page, dialog.locator(".resource-options .resource-art, .resource-selected .resource-art"));
    await dialog.locator('[data-tour="amount"]').fill(count);
    await dialog.locator('[data-tour="resource-confirm"]').click();
    await dialog.waitFor({ state: "hidden" });
  }
  await add("自选奖励");
  await checkIconCells(page, bundle.locator(".resource-trigger .resource-art"));
  const name = bundle.getByRole("textbox", { name: "名称", exact: true });
  await name.fill("战士礼包");
  await name.press("Enter");
  await bundle.getByText("物品组：战士礼包（2 种物品）").waitFor();
  await item(0, "minecraft:diamond", "2-5");
  await item(1, "minecraft:apple", "3");
  assert.equal(await icon.inputValue(), "minecraft:diamond");
  const grip = index => rows.nth(index).locator(".bundle-grip");
  await grip(0).scrollIntoViewIfNeeded();
  await grip(1).dragTo(grip(0));
  assert.equal(await icon.inputValue(), "minecraft:apple");
  assert.equal(await rows.nth(1).getByLabel("数量", { exact: true }).inputValue(), "2-5");
  await bundle.locator('[data-tour="icon-picker"]').click();
  await checkIconCells(page, page.locator(".icon-grid img"));
  await page.getByRole("dialog").locator('button[title="minecraft:diamond"]').click();
  assert.equal(await icon.inputValue(), "minecraft:diamond");
  await bundle.getByRole("button", { name: "使用第一项物品" }).click();
  assert.equal(await icon.inputValue(), "minecraft:apple");
  const append = bundle.getByRole("button", { name: /添加物品/ });
  for (let i = 2; i < 8; i++) await append.click();
  assert.equal(await rows.count(), 8);
  assert.equal(await append.count(), 0);
  for (let i = 8; i > 2; i--) await rows.last().getByRole("button", { name: "删除" }).click();
  assert.ok(await rows.last().getByRole("button", { name: "删除" }).isDisabled());
  await add("随机奖励");
  assert.equal(await name.inputValue(), "");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
