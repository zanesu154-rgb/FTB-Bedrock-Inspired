import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(6000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const open = page.getByRole("button", { name: "生成整行" });
  const dialog = page.getByRole("dialog", { name: "生成整行" });
  const axis = dialog.getByLabel("方向");
  const step = dialog.getByLabel("间距", { exact: true });
  const submit = dialog.getByRole("button", { name: "生成", exact: true });
  await page.locator(".editor-tree").getByRole("button", { name: "+ 新页面" }).click();
  await open.click();
  assert.equal(await axis.inputValue(), "x");
  assert.equal(await step.inputValue(), "40");
  await axis.selectOption("y");
  for (const value of ["33", "256.5", "257"]) {
    await step.fill(value);
    await submit.click();
    await dialog.getByRole("alert").waitFor();
    assert.equal(await page.locator("[data-quest]").count(), 0);
  }
  await step.fill("45");
  await submit.click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await page.locator("[data-quest]").count(), 5);
  await page.reload();
  await open.click();
  assert.equal(await axis.inputValue(), "y");
  assert.equal(await step.inputValue(), "45");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
