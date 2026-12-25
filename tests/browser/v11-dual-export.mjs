import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const { port } = server.httpServer.address();
  const url = `http://127.0.0.1:${port}${base}`;
  for (const [locale, label] of [["zh-CN", "同时导出手机尺寸（内容相同，手机上需滚动查看）"], ["en-US", "Also export at phone size (same content, scroll to view on phones)"]]) {
    const context = await browser.newContext({ locale, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await skipStartupDialogs(page);
    await page.addInitScript((code) => {
      if (code === "en-US") localStorage.setItem("tzgq.siteLocale", "en_US");
    }, locale);
    await page.goto(url);
    await page.locator(".quest-map-svg").waitFor();
    if (locale === "zh-CN") {
      // The full demo has a page wider than the phone viewport.
      await page.locator(".main-menu > summary").click();
      await page.getByRole("button", { name: "新建", exact: true }).click();
      const create = page.getByRole("dialog", { name: "新建项目" });
      await create.getByLabel("项目名").fill("双端导出");
      await create.getByRole("button", { name: "新建", exact: true }).click();
      await page.getByText("还没有任务，双击画布添加").waitFor();
      await page.locator(".graph-embedded").dblclick();
      await page.locator("[data-quest]").first().waitFor();
    }
    // One full-screen pack suits both devices, so only the sized books offer a second one.
    await page.locator("#details-panel .prop-tabs button").last().click();
    await page.locator("label").filter({ hasText: locale === "zh-CN" ? "目标设备" : "Target device" }).locator("select").selectOption("desktop");
    let resume;
    const pending = new Promise(resolve => { resume = resolve; });
    if (locale === "zh-CN") await page.route("**/template/manifest.json", async route => {
      await pending;
      await route.continue();
    }, { times: 1 });
    const exportName = locale === "zh-CN" ? "导出附加包" : "Export add-on";
    await page.getByRole("button", { name: exportName, exact: true }).click();
    const box = page.getByRole("checkbox", { name: label });
    await box.waitFor();
    assert.equal(await box.isChecked(), false);
    if (locale === "zh-CN") {
      const dialog = page.getByRole("dialog");
      const calculating = dialog.getByRole("button", { name: "计算中…", exact: true });
      assert.ok(await calculating.isDisabled());
      resume();
      const version = dialog.getByLabel("版本", { exact: true });
      const download = dialog.getByRole("button", { name: "下载", exact: true });
      const confirm = dialog.getByRole("checkbox", { name: /确认带警告导出|我知道超限/ });
      if (await confirm.count()) await confirm.check();
      await download.waitFor();
      let rebuilds = 0;
      page.on("request", request => {
        if (request.url().endsWith("/template/manifest.json")) rebuilds++;
      });
      const initial = await version.inputValue();
      await box.check();
      await download.click();

      await dialog.locator("a[download]").nth(1).waitFor();
      const summary = await dialog.innerText();
      assert.match(summary, /_desktop_.*\.mcaddon · 电脑 \d+×\d+/);
      assert.match(summary, /_phone_.*\.mcaddon · 手机 360×170/);
      assert.equal(await version.inputValue(), initial);
      await version.fill("0.0.0");
      assert.equal(await dialog.getByRole("alert").innerText(), "导出版本必须高于上次发布的版本。");
      assert.ok(await download.isDisabled());
      await version.fill(initial);
      assert.ok(await download.isEnabled());
      assert.equal(rebuilds, 0);
      await dialog.getByRole("button", { name: "取消", exact: true }).click();
      await page.getByText("已保存到本浏览器", { exact: true }).first().waitFor();
      await page.getByRole("button", { name: exportName, exact: true }).click();
      await download.waitFor();
      assert.equal(await version.inputValue(), initial);

      // A committed edit from another tab must invalidate the open dialog's preview.
      const other = await page.context().newPage();
      await skipStartupDialogs(other);
      await other.goto(url);
      await other.locator(".quest-map-svg").waitFor();
      await other.getByRole("button", { name: exportName, exact: true }).click();
      const skin = other.getByRole("dialog").getByLabel("皮肤", { exact: true });
      await skin.selectOption("btb");
      await page.waitForFunction(() => document.querySelector('dialog[open] select')?.value === "btb");
      await download.waitFor();
      assert.equal(await version.inputValue(), "1.0.1");
      await other.getByRole("dialog").getByRole("button", { name: "取消", exact: true }).click();
      await other.locator("#details-panel .prop-tabs button").last().click();
      await other.locator("label").filter({ hasText: "目标设备" }).locator("select").selectOption("phone");
      await dialog.getByRole("checkbox", { name: "同时导出电脑尺寸" }).waitFor();
      await dialog.getByText("想为电脑单独排版，请复制当前项目，并把副本的书本尺寸设为电脑。").waitFor();
      await download.waitFor();
      await other.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
