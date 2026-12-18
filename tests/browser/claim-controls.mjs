import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1600, height: 1600 } });
    page.setDefaultTimeout(15000);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${port}${base}`);
    const node = id => page.locator(`[data-quest="${id}"] svg`).first();
    const exclusion = { name: "不参与「全部领取」" };
    const exclude = page.getByRole("switch", exclusion);
    const batchExclude = page.getByRole("checkbox", exclusion);
    await node("ready").click();
    await exclude.focus();
    await page.keyboard.press("Space");
    assert.ok(await exclude.isChecked());
    await node("supplies").click({ modifiers: ["Shift"] });
    assert.ok(await batchExclude.evaluate(input => input.indeterminate));
    await batchExclude.check();
    // Clicking a member retains the group for dragging. Shift-click to isolate supplies.
    await node("ready").click({ modifiers: ["Shift"] });
    assert.ok(await exclude.isChecked());
    await node("ready").click();
    assert.ok(await exclude.isChecked());
    await page.keyboard.press("Control+z");
    await node("supplies").click();
    assert.equal(await exclude.isChecked(), false);
    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    await page.getByLabel("模拟进度").selectOption("claimable");
    await page.locator('[data-preview-quest="ready"]').click();
    const batch = page.getByRole("button", { name: "领取全部", exact: true });
    await batch.click();
    const prompt = page.getByText("领取全部奖励？", { exact: true });
    await prompt.waitFor();
    await page.locator('[data-ui-control="confirmation"]').getByRole("button", { name: "确认", exact: true }).click();
    await prompt.waitFor({ state: "hidden" });
    await page.getByLabel("模拟进度").selectOption("active");
    await page.getByRole("button", { name: "立即检查", exact: true }).waitFor();
  } finally { await browser.close(); }
} finally { await server.close(); }
