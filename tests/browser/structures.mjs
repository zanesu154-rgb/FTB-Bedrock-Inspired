import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
  await page.goto(url);
  const fileMenu = page.getByText("文件", { exact: true });
  await page.locator('[data-quest="ready"] svg').click();
  const add = page.locator(".entry-toolbar").getByRole("button", { name: "添加条件" });
  const structure = page.getByRole("menuitem", { name: /进入结构/ });
  await add.click();
  assert.ok(await structure.isDisabled());
  assert.match(await structure.innerText(), /请先导入/);
  await page.keyboard.press("Escape");
  await fileMenu.click();
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify({ header: { name: "World testing", uuid: "11111111-1111-4111-8111-111111111111", version: [1, 0, 0] } }));
  zip.file("worldgen/structure_sets/set.json", JSON.stringify({ "minecraft:structure_set": {
    structures: [{structure:"ms:ruin"}], placement: {type:"minecraft:random_spread", spacing:20, separation:4, salt:5}
  }}));
  zip.file("texts/zh_CN.lang", "structure.ms:ruin.name=遗迹");
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "world.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.locator(".pack-name-row").filter({ hasText: "world.mcaddon" }).first().waitFor();
  await fileMenu.click();
  await page.locator('[data-quest="ready"] svg').click();
  await add.click();
  await structure.click();
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.locator("select").inputValue(), "ms:ruin");
  assert.match(await dialog.locator("option").innerText(), /遗迹/);
  assert.equal(await dialog.locator("ol li").count(), 6);
  assert.equal(await dialog.getByRole("spinbutton").inputValue(), "32");
  await dialog.getByRole("spinbutton").fill("48");
  await dialog.locator("button.primary").click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByText(/遗迹.*48/).first().waitFor();
  const hint = "使用此条件后，任务包需要基岩版 26.10 或更高版本";
  await page.locator(".editor-status").filter({ hasText: hint }).waitFor();
  await page.locator('[data-tour="validation"]').click();
  assert.ok((await page.locator(".issues-list").innerText()).includes(hint));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
