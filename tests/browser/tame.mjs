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
  await fileMenu.click();
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify({ header: { name: "Pets", uuid: "11111111-1111-4111-8111-111111111111", version: [1, 0, 0] } }));
  zip.file("entities/pet.json", JSON.stringify({ "minecraft:entity": {
    description: { identifier: "ms:pet", is_spawnable: true }, components: { "minecraft:health": { value: 20 }, "minecraft:physics": {} }
  } }));
  zip.file("entities/kitten.json", JSON.stringify({ "minecraft:entity": {
    description: { identifier: "ms:kitten", is_spawnable: true },
    component_groups: { wild: { "minecraft:tameable": {} } }
  } }));
  zip.file("texts/zh_CN.lang", "entity.ms:pet.name=宠物\nentity.ms:kitten.name=幼猫");
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "world.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.locator(".pack-name-row").filter({ hasText: "world.mcaddon" }).first().waitFor();
  await fileMenu.click();
  await page.locator('[data-quest="ready"] svg').click();
  await page.locator(".entry-toolbar").getByRole("button", { name: "添加条件" }).click();
  await page.getByRole("menuitem", { name: /驯服动物/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[data-tour="pick-minecraft:wolf"]').waitFor();
  await dialog.locator('[data-tour="pick-ms:kitten"]').waitFor();
  assert.equal(await dialog.locator('[data-tour="pick-ms:pet"]').count(), 0);
  const ids = await dialog.locator('[data-tour^="pick-minecraft:"]').evaluateAll(nodes => nodes.map(n => n.dataset.tour.slice(15)).sort());
  assert.deepEqual(ids, ["cat","donkey","horse","llama","mule","parrot","wolf"]);
  await dialog.getByLabel("全部显示").check();
  await dialog.locator('[data-tour="resource-search"]').fill("ms:pet");
  await dialog.locator('[data-tour="pick-ms:pet"]').click();
  await dialog.locator('[data-tour="resource-confirm"]').click();
  await page.getByText(/导入的实体未检测到驯服组件/).waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
