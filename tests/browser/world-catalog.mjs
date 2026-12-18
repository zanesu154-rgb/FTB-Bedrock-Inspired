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
  const status = page.locator(".file-menu .pack-catalog-import small[role=status]");
  const language = page.locator(".language-menu:visible");
  async function switchLanguage(locale) {
    await language.locator("summary").click();
    await language.locator('[lang="' + locale + '"]').click();
    await page.locator(".file-menu:visible summary").first().click();
  }
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "empty.mcpack", mimeType: "application/zip", buffer: await new JSZip().generateAsync({ type: "nodebuffer" }),
  });
  await status.filter({ hasText: "主包读取失败" }).waitFor();
  await switchLanguage("en-US");
  assert.match(await status.innerText(), /^Unable to read main pack · No item, block/);
  await switchLanguage("zh-CN");
  assert.match(await status.innerText(), /^主包读取失败 · 没有找到物品/);
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify({ header: { name: "World testing", uuid: "11111111-1111-4111-8111-111111111111", version: [1, 0, 0] } }));
  zip.file("scripts/main.js", 'event.dimensionRegistry.registerCustomDimension("ms:inner_world")');
  zip.file("biomes/custom.json", JSON.stringify({ "minecraft:biome": { description: { identifier: "ms:grove" } } }));
  zip.file("texts/zh_CN.lang", "dimension.ms:inner_world.name=内世界\nbiome.ms:grove.name=树丛");
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "world.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.locator(".pack-name-row").filter({ hasText: "world.mcaddon" }).first().waitFor();
  assert.equal(await status.innerText(), "已识别 2 项资源");
  await switchLanguage("en-US");
  assert.equal(await status.innerText(), "Found 2 resources");
  await switchLanguage("zh-CN");
  assert.equal(await status.innerText(), "已识别 2 项资源");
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
  const chapter = page.locator(".tree-campaign .tree-children .tree-entry").first();
  const title = await chapter.getAttribute("aria-label");
  await chapter.click();
  await page.getByText("本章需要：World testing · 1.0.0", { exact: true }).waitFor();
  await page.locator(".tree-campaign > .tree-entry").first().click();
  const policy = page.getByLabel("缺包章节作为前置时");
  assert.equal(await policy.inputValue(), "satisfied");
  await policy.selectOption("blocked");
  assert.equal(await policy.inputValue(), "blocked");
  await page.locator('[data-tour="validation"]').click();
  const hints = await page.locator(".issues-list").innerText();
  assert.match(hints, /提示.*ms:upper_realm.*此 ID 未在已导入的包中找到/);
  assert.doesNotMatch(hints, /ms:grove/);
  const required = "已引用主包中的群系或维度，请确认世界中已安装该主包";
  assert.ok(hints.includes(required));
  await page.locator('[data-tour="open-export"]').click();
  const group = page.getByRole("group", { name: "附属包依赖" });
  const optional = group.getByRole("radio", { name: "按章节可选" });
  const mandatory = group.getByRole("radio", { name: "全部必需" });
  assert.ok(await optional.isChecked());
  assert.deepEqual(await group.locator("li").allTextContents(), [title + "：需要 World testing · 1.0.0"]);
  await mandatory.check();
  assert.ok(!(await optional.isChecked()));
  await group.getByText(title + "：需要 World testing · 1.0.0", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.ok(!(await page.locator(".issues-list").innerText()).includes(required));
  // Replace a referenced pack while required mode is already selected.
  await fileMenu.click();
  zip.file("manifest.json", JSON.stringify({ header: { name: "Incomplete" } }));
  page.once("dialog", prompt => prompt.accept());
  await page.getByLabel("导入主包", { exact: true }).setInputFiles({
    name: "incomplete.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.locator(".pack-name-row").filter({ hasText: "incomplete.mcaddon" }).first().waitFor();
  await fileMenu.click();
  await page.locator(".issues-list").getByText(/Incomplete 缺少 UUID 或版本号/).first().waitFor();
  await page.locator('[data-tour="open-export"]').click();
  assert.ok(await mandatory.isDisabled());
  assert.ok(await mandatory.isChecked());
  await group.getByText(/Incomplete 缺少 UUID 或版本号/).waitFor();
  await optional.check();
  assert.ok(await mandatory.isDisabled());
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.doesNotMatch(await page.locator(".issues-list").innerText(), /Incomplete 缺少 UUID/);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
