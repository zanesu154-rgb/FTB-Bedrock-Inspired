import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(12000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const title = page.locator(".project-card strong");
  const locale = page.locator(".locale-picker");
  const original = await title.innerText();
  async function rename(value, key) {
    await title.dblclick();
    const input = page.locator(".project-card input");
    await input.fill(value);
    await input.press(key);
  }
  await rename("取消", "Escape");
  assert.equal(await title.innerText(), original);
  await rename("探险手册", "Enter");
  await locale.selectOption("en_US");
  assert.equal(await title.innerText(), original);
  await rename("Adventure Book", "Enter");
  await locale.selectOption("zh_CN");
  assert.equal(await title.innerText(), "探险手册");
  await page.getByRole("button", { name: "导出附加包" }).click();
  const dialog = page.getByRole("dialog", { name: "导出 .mcaddon" });
  await dialog.waitFor();
  assert.equal(await dialog.getByLabel("包名").count(), 0);
  const confirm = dialog.getByRole("checkbox", { name: /确认带警告导出|我知道超限/ });
  if (await confirm.count()) await confirm.check();
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "下载" }).click();
  const download = await pending;
  assert.equal(download.suggestedFilename(), "探险手册.mcaddon");
  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  for (const pack of ["Quests_BP", "Quests_RP"]) {
    const manifest = JSON.parse(await zip.file(`${pack}/manifest.json`).async("string"));
    assert.equal(manifest.header.name, "pack.name");
    for (const [key, value] of [["zh_CN", "探险手册"], ["en_US", "Adventure Book"]]) {
      const text = await zip.file(`${pack}/texts/${key}.lang`).async("string");
      assert.ok(text.split("\n").includes("pack.name=" + value));
    }
  }
  await page.reload();
  await locale.selectOption("en_US");
  assert.equal(await title.innerText(), "Adventure Book");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
