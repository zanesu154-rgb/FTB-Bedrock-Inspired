import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
  await page.getByText("文件", { exact: true }).click();
  await page.getByRole("button", { name: "导入备份" }).click();
  const dialog = page.getByRole("dialog", { name: "导入备份" });
  await dialog.locator("input[type=file]").setInputFiles({
    name: "trail.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
  });
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.getByText("穿过传送门", { exact: true }).first().click();
  const rule = page.getByLabel("章节解锁");
  await rule.selectOption("quests");
  await page.getByPlaceholder("搜索标题或 ID").fill("ready");
  await page.locator(".dependency-options").getByRole("button", { name: /ready/ }).click();
  assert.equal(await page.getByLabel("依赖组合").inputValue(), "all");

  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  const lock = page.locator('[data-ui-control="chapter_lock"]');
  await lock.waitFor();
  assert.equal(await lock.getAttribute("data-texture"), "textures/tzgq/icon_lock");
  const lockedQuestIcon = page.locator('[data-ui-control="node_status"][data-texture="textures/tzgq/status_badge_l"]');
  await lockedQuestIcon.first().waitFor();
  assert.ok(await page.locator('[data-ui-control="locked_shade"]').count() > 0);
  assert.ok(await page.locator('[data-ui-control^="preview_edges_"]:has(+ * [data-preview-quest="ready"]) [data-ui-control^="hover_edge_"]').count() > 0);
  const lockedCountBefore = await lockedQuestIcon.count();
  assert.equal(await page.locator(".package-shell").getByRole("button", { name: "穿过传送门", exact: true }).count(), 0);
  await page.locator('[data-preview-quest="ready"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "已完成", exact: true }).click();
  await lock.waitFor({ state: "hidden" });
  assert.ok(await lockedQuestIcon.count() < lockedCountBefore);
  await page.locator(".package-shell").getByRole("button", { name: "穿过传送门", exact: true }).click();
  await page.locator('[data-preview-quest="nether"]').waitFor();

  await page.getByRole("button", { name: "编辑", exact: true }).click();
  assert.equal(await page.locator('[data-ui-control="node_status"][data-texture="textures/tzgq/status_badge_l"]').count(), 0);
  assert.equal(await page.locator(".node-locked-icon").count(), 0);
  await page.locator('[data-quest="nether"] svg').click();
  await page.locator(".inspector-quest summary").filter({ hasText: /^依赖/ }).click();
  await page.getByLabel("依赖组合").selectOption("count");
  await page.getByLabel("所需前置数量").fill("99");
  await page.getByText(/前置数量必须介于/).first().waitFor();
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
