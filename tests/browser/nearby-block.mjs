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
  zip.file("manifest.json", JSON.stringify({ header: { name: "World testing", uuid: "11111111-1111-4111-8111-111111111111", version: [1, 0, 0] } }));
  zip.file("dimension/inner.json", JSON.stringify({ "minecraft:dimension": { description: { identifier: "ms:inner_world" } } }));
  zip.file("blocks/altar.json", JSON.stringify({ "minecraft:block": { description: {
    identifier: "ms:altar", menu_category: { category: "items" },
  } } }));
  zip.file("texts/zh_CN.lang", "dimension.ms:inner_world.name=内世界\ntile.ms:altar.name=祭坛");
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "world.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.locator(".pack-name-row").filter({ hasText: "world.mcaddon" }).first().waitFor();
  await fileMenu.click();
  await page.locator('[data-quest="ready"] svg').click();
  await page.locator(".entry-toolbar").getByRole("button", { name: "添加条件" }).click();
  await page.getByRole("menuitem", { name: /附近有指定方块/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[data-tour="pick-ms:altar"]').click();
  await dialog.getByLabel("多选").check();
  await dialog.locator('[data-tour="resource-search"]').fill("trial_spawner");
  await dialog.locator('[data-tour="pick-minecraft:trial_spawner"]').click();
  await dialog.locator('[data-tour="amount"]').fill("2");
  await dialog.locator('[data-tour="resource-confirm"]').click();
  const card = page.locator('[data-entry-key^="conditions/"]').filter({ hasText: "附近有指定方块" });
  const radius = card.getByLabel(/扫描半径/);
  assert.equal(await radius.inputValue(), "6");
  await radius.fill("8");
  await radius.press("Tab");
  await card.getByText(/玩家自己放置/).waitFor();
  await card.locator(".resource-trigger").filter({ hasText: "维度" }).click();
  await dialog.locator('[data-tour="pick-ms:inner_world"]').click();
  await dialog.locator('[data-tour="resource-confirm"]').click();
  assert.match(await card.innerText(), /内世界.*半径 8 格内至少有 2 个.*祭坛/);
  if (process.env.NEARBY_SHOT) await card.screenshot({ path: process.env.NEARBY_SHOT });
  await card.getByRole("button", { name: "不限维度" }).click();
  assert.doesNotMatch(await card.innerText(), /内世界/);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
