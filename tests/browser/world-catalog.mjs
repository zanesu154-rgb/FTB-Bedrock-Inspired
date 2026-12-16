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
  await page.addInitScript(() => localStorage.setItem("btb.tour.v1.seen", "1"));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
  await page.goto(url);
  const fileMenu = page.getByText("文件", { exact: true });
  await fileMenu.click();
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify({ header: { name: "World testing" } }));
  zip.file("dimension/inner.json", JSON.stringify({ "minecraft:dimension": { description: { identifier: "ms:inner_world" } } }));
  zip.file("biomes/custom.json", JSON.stringify({ "minecraft:biome": { description: { identifier: "ms:grove" } } }));
  zip.file("texts/zh_CN.lang", "dimension.ms:inner_world.name=内世界\nbiome.ms:grove.name=树丛");
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "world.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.locator(".pack-name-row").filter({ hasText: "world.mcaddon" }).first().waitFor();
  await fileMenu.click();
  await page.locator('[data-quest="ready"] svg').click();
  for (const [type, id, name] of [["到达群系", "ms:grove", "树丛"], ["到达维度", "ms:inner_world", "内世界"]]) {
    await page.locator(".entry-toolbar").getByRole("button", { name: "添加条件" }).click();
    await page.getByRole("menuitem", { name: new RegExp(type) }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator(".resource-group-heading").first().waitFor();
    assert.deepEqual(await dialog.locator(".resource-group-heading").allTextContents(), ["World testing", "原版和编辑器资源"]);
    const option = dialog.locator(`[data-tour="pick-${id}"]`);
    assert.match(await option.innerText(), new RegExp(name));
    if (type === "到达维度") await dialog.getByLabel("输入 ID").fill("ms:upper_realm");
    else await option.click();
    await dialog.locator('[data-tour="resource-confirm"]').click();
    await dialog.waitFor({ state: "hidden" });
  }
  await page.locator('[data-tour="validation"]').click();
  const hints = await page.locator(".issues-list").innerText();
  assert.match(hints, /提示.*ms:upper_realm.*此 ID 未在已导入的包中找到/);
  assert.doesNotMatch(hints, /ms:grove/);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
