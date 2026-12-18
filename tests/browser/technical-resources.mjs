import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.getByText("文件", { exact: true }).click();
  await page.getByLabel("导入主包文件夹", { exact: true }).setInputFiles(resolve("tests/fixtures/addon-mini"));
  await page.getByText("已识别 8 项资源", { exact: true }).waitFor();

  async function openPicker(type) {
    await page.locator('[data-quest="ready"] svg').click();
    await page.locator(".entry-toolbar").getByRole("button", { name: "添加条件" }).click();
    await page.getByRole("menuitem", { name: type }).click();
    return page.getByRole("dialog", { name: /选择资源/ });
  }

  const entityPicker = await openPicker(/击杀/);
  await entityPicker.getByRole("textbox").fill("unspawnable_boss");
  const boss = entityPicker.getByRole("button", { name: /ms:unspawnable_boss/ });
  await boss.waitFor();
  assert.equal(await boss.locator("xpath=ancestor::details").count(), 0);
  await entityPicker.getByRole("textbox").fill("placement_marker");
  const marker = entityPicker.getByRole("button", { name: /ms:placement_marker/ });
  await entityPicker.getByText("技术实体 (1)", { exact: true }).waitFor();
  assert.equal(await marker.count(), 0);
  await entityPicker.getByText("技术实体 (1)", { exact: true }).click();
  await marker.click();
  const visibility = entityPicker.getByLabel("实体在选择器中的显示");
  await visibility.selectOption("shown");
  assert.equal(await marker.locator("xpath=ancestor::details").count(), 0);
  await page.keyboard.press("Escape");
  await page.locator(".save-status").filter({ hasText: "已保存到本浏览器" }).waitFor();
  await page.reload();

  const reopened = await openPicker(/击杀/);
  await reopened.getByRole("textbox").fill("placement_marker");
  await marker.click();
  assert.equal(await visibility.inputValue(), "shown");
  await visibility.selectOption("hidden");
  await reopened.getByText("技术实体 (1)", { exact: true }).waitFor();
  assert.equal(await marker.count(), 0);
  await page.keyboard.press("Escape");

  const itemPicker = await openPicker(/收集/);
  await itemPicker.getByRole("textbox").fill("末影龙");
  await itemPicker.getByRole("button", { name: /minecraft:ender_dragon_spawn_egg/ }).waitFor();
  await itemPicker.getByRole("textbox").fill("lit_furnace");
  assert.equal(await itemPicker.getByRole("button", { name: /minecraft:lit_furnace/ }).count(), 0);
  await itemPicker.getByLabel("显示技术资源").check();
  await itemPicker.getByRole("button", { name: /minecraft:lit_furnace/ }).waitFor();
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
