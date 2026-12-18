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
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.getByText("文件", { exact: true }).click();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  async function pack(name) {
    const zip = new JSZip();
    zip.file("manifest.json", JSON.stringify({ header: { name } }));
    zip.file("items/token.json", JSON.stringify({
      "minecraft:item": { description: { identifier: name + ":token", category: "Items" } }
    }));
    zip.file("items/panel.json", JSON.stringify({
      "minecraft:item": { description: { identifier: name + ":panel" } }
    }));
    zip.file("blocks/panel.json", JSON.stringify({
      "minecraft:block": { description: { identifier: name + ":screen", menu_category: { category: "none" } } }
    }));
    zip.file("entities/cow.json", JSON.stringify({
      "minecraft:entity": { description: { identifier: name + ":cow", is_spawnable: true },
        components: { "minecraft:health": { value: 10 } } }
    }));
    return { name: name + ".mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }) };
  }
  const main = page.getByLabel("导入主包", { exact: true });
  const append = page.getByLabel("追加附属", { exact: true });
  assert.equal(await main.evaluate(input => input.multiple), false);
  assert.equal(await append.count(), 0);
  await main.setInputFiles(await pack("basepack"));
  const empty = { name: "empty.zip", mimeType: "application/zip", buffer: await new JSZip().generateAsync({ type: "nodebuffer" }) };
  await append.setInputFiles([await pack("alpha"), empty, await pack("beta")]);
  const toggle = page.getByRole("button", { name: "已启用的附属包" });
  await toggle.click();
  await page.locator(".addon-list li").nth(1).waitFor();
  assert.deepEqual(await page.locator(".addon-list li").allTextContents(), ["alpha.mcaddon", "beta.mcaddon"]);
  await page.reload();
  await page.getByText("文件", { exact: true }).click();
  await toggle.click();
  await page.locator(".addon-list li").nth(1).waitFor();
  await page.getByText("文件", { exact: true }).click();

  async function openPicker(type) {
    await page.locator('[data-quest="ready"] svg').click();
    await page.locator(".entry-toolbar").getByRole("button", { name: "添加条件" }).click();
    await page.getByRole("menuitem", { name: type }).click();
    return page.getByRole("dialog", { name: /选择资源/ });
  }

  for (const [locale, type] of [["zh_CN", /击杀/], ["en_US", /收集/]]) {
    await page.locator(".locale-picker").selectOption(locale);
    const picker = await openPicker(type);
    await picker.locator(".resource-group-heading").nth(2).waitFor();
    assert.deepEqual((await picker.locator(".resource-group-heading").allTextContents()).slice(0, 3), ["alpha", "basepack", "beta"]);
    if (locale === "en_US") {
      const toggle = picker.getByLabel("显示技术资源", { exact: true });
      const panel = picker.getByRole("button", { name: /basepack:panel/ });
      const screen = picker.getByRole("button", { name: /basepack:screen/ });
      const visibility = picker.getByLabel("物品或方块在选择器中的显示");
      await picker.getByText(/menu_category/).waitFor();
      assert.equal(await panel.count(), 0);
      assert.equal(await screen.count(), 0);
      await toggle.check();
      await screen.waitFor();
      await panel.click();
      await visibility.selectOption("shown");
      await toggle.uncheck();
      await panel.waitFor();
      assert.equal(await screen.count(), 0);
      await visibility.selectOption("auto");
      assert.equal(await panel.count(), 0);
      assert.match(await picker.locator(".resource-selected").textContent(), /basepack:panel/);
      const normal = picker.getByRole("button", { name: /basepack:token/ });
      await normal.click();
      await visibility.selectOption("hidden");
      assert.equal(await normal.count(), 0);
      await toggle.check();
      await normal.waitFor();
      await visibility.selectOption("auto");
    }
    await page.keyboard.press("Escape");
  }
  await page.getByText("文件", { exact: true }).click();
  page.once("dialog", dialog => dialog.dismiss());
  await main.setInputFiles(await pack("replacement"));
  await page.locator(".addon-list li").nth(1).waitFor();
  page.once("dialog", dialog => dialog.accept());
  await main.setInputFiles(await pack("replacement"));
  await page.getByText(/主包 · replacement.mcaddon/).waitFor();
  await toggle.click();
  await page.getByText("暂无附属包").waitFor();
  await page.setViewportSize({ width: 390, height: 820 });
  await page.locator(".compact-menu > summary").click();
  await toggle.click();
  await page.getByText("暂无附属包").waitFor();
  assert.ok(await page.locator(".compact-menu-items").evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
