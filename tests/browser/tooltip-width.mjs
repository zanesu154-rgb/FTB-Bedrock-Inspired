import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", deviceScaleFactor: 2, viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
  backup.config.schemaVersion = 2;
  backup.view.preview = "derived";
  // Use the current English template instead of the legacy backup override.
  delete backup.lang.en_US["tzgq.ui.item"];
  backup.config.campaigns[0].quests[0].rewards = [{
    id: "choice", type: "choice", options: [
      { type: "item", itemId: "minecraft:bread", count: 6 },
      { type: "item", itemId: "minecraft:torch", count: 8 },
      { type: "item", itemId: "minecraft:diamond", count: 1 },
    ],
  }];
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator(".file-menu > summary").click();
  await page.getByRole("button", { name: "导入备份", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "导入备份" });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "progress.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
  });
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  for (const locale of ["en_US", "zh_CN"]) {
    await page.getByRole("combobox", { name: "预览语言" }).selectOption(locale);
    await page.locator('[data-preview-quest="ready"]').click();
    const reward = page.locator('[data-ui-control="reward_target_0"]').getByRole("button");
    await reward.hover();
    const tip = reward.locator(".preview-tooltip");
    await tip.waitFor();
    const rows = await tip.locator(":scope > div").evaluateAll(nodes => nodes.map(n => [n.textContent, n.offsetHeight]));
    assert.deepEqual(rows.slice(0, 2), locale === "en_US"
      ? [["Choose 1 of 3", 11], ["- 6 × Bread", 11]]
      : [["自选奖励（3 选 1）", 11], ["- 奖励 6 个 面包", 11]]);
    assert.equal(rows.length, 4);
    assert(rows.every(([, height]) => height === 11));
    if (process.env.SCREENSHOT_DIR) await page.locator(".canvas-content").screenshot({ path: process.env.SCREENSHOT_DIR + "/" + locale + ".png" });
    await page.reload();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
