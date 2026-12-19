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
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify({ header: { name: "Tools", uuid: "11111111-1111-4111-8111-111111111111", version: [1, 0, 0] } }));
  for (const [kind, name] of [["item","hammer"], ["block","rock"]]) {
    zip.file(kind + "s/" + name + ".json", JSON.stringify({ ["minecraft:" + kind]: {
      description: { identifier: "test:" + name, menu_category: { category: "items" } }, components: {},
    } }));
  }
  await page.locator(".file-menu > summary").click();
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "tools.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.locator(".pack-name-row").filter({hasText:"tools.mcaddon"}).first().waitFor();
  await page.locator(".file-menu > summary").click();
  await page.locator('[data-quest="ready"] svg').click();
  const dialog = page.getByRole("dialog");
  async function pick(...ids) {
    if (ids.length > 1) await dialog.getByLabel("多选", {exact:true}).check();
    for (const id of ids) {
      await dialog.locator('[data-tour="resource-search"]').fill(id);
      await dialog.locator(`[data-tour="pick-${id}"]`).click();
    }
    await dialog.locator('[data-tour="resource-confirm"]').click();
    await dialog.waitFor({state:"hidden"});
  }
  const last = page.locator('[data-tour="last-condition"]:visible').last();
  const hint = last.getByText("自定义文字会完整替换自动描述", { exact: false });
  const when = last.locator(".when-fields");
  async function add(type, id) {
    await page.locator(".entry-toolbar").getByRole("button", {name:"添加条件"}).click();
    await page.getByRole("menuitem", {name:new RegExp(type)}).click();
    await pick(id);
    assert.equal(await hint.count(), 0);
    if (type === "使用物品") await last.getByText(/在空中右键不会计数/).waitFor();
    if (type === "使用物品") await when.locator("summary").click();
    else assert.equal(await when.evaluate(el => el.open), true);
    await when.locator("fieldset .resource-trigger").click();
  }
  await add("使用物品", "test:hammer");
  await pick("test:rock", "minecraft:dirt");
  await when.getByLabel("需要潜行").check();
  assert.match(await when.innerText(), /test:rock/);
  assert.match(await when.innerText(), /minecraft:dirt/);
  assert.doesNotMatch(await last.innerText(), /在空中右键不会计数/);
  await add("破坏方块", "minecraft:stone");
  await pick("test:hammer", "minecraft:iron_pickaxe");
  await hint.waitFor();
  await when.getByLabel("空手").check();
  await when.getByLabel("物品标签").fill("minecraft:is_pickaxe");
  await when.getByLabel("物品标签").press("Tab");
  assert.match(await when.innerText(), /test:hammer/);
  assert.match(await when.innerText(), /minecraft:iron_pickaxe/);
  await when.locator("summary").click();
  assert.match(await when.locator("summary").innerText(), /手持物品.*铁镐.*minecraft:is_pickaxe/);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.httpServer.close();
}
