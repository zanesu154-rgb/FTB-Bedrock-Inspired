import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
  backup.config.schemaVersion = 2;
  backup.view.preview = "derived";
  const [first, second, third] = backup.config.campaigns[0].quests;
  first.rewards = second.rewards;
  second.visibility = "hidden";
  second.autoClaim = true;
  third.excludeFromClaimAll = true;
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
  const node = id => page.locator('[data-preview-quest="'+id+'"]');
  const state = (id, status) => page.locator('.package-node:has([data-preview-quest="'+id+'"]) [data-texture$="_'+status+'"]').first().waitFor();
  const detail = page.locator('[data-ui-control^="tzgq_detail_"]');
  const press = name => detail.getByRole("button",{name,exact:true}).click();
  const reset = () => page.getByRole("button",{name:"重置模拟"}).click();
  await state("ready","active");
  await state("hunter","locked");
  assert.equal(await node("supplies").count(),0);
  await node("ready").click();
  await press("立即检查");
  await press("领取奖励");
  await press("返回");
  await state("ready","complete");
  await state("hunter","active");
  await node("supplies").click();
  await press("立即检查");
  await press("返回");
  await state("supplies","complete");
  await reset();
  await state("ready","active");
  await state("hunter","locked");
  assert.equal(await node("supplies").count(),0);
  await page.getByLabel("模拟进度").selectOption("claimable");
  await page.locator('[data-ui-control="footer"]').getByRole("button",{name:"全部领取"}).click();
  await page.locator('[data-ui-control="modal_body"]').getByRole("button",{name:"确认"}).click();
  await state("ready","complete");
  await state("hunter","claimable");
} finally {
  await browser.close();
  await server.close();
}
