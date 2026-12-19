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
  const campaign = backup.config.campaigns[0];
  const [a,b,c] = campaign.quests;
  a.rewards = b.rewards;
  b.deps = [];
  campaign.chapters[0].pages[0].edges = [{from:a.id,to:c.id}];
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
  await page.locator('[data-quest="hunter"] svg').first().click();
  const form = page.locator(".inspector-quest");
  const visibility = form.locator('[data-tour="visibility"]');
  await visibility.selectOption("hidden");
  const summary = form.locator("summary").filter({hasText:/^依赖/});
  await summary.click();
  const row = id => form.locator('.dependency-tag[data-id="'+id+'"]');
  const unlock = id => row(id).getByRole("checkbox",{name:"解锁需要"});
  const reveal = id => row(id).getByRole("checkbox",{name:"显示需要"});
  const warning = form.locator('.dependency-picker .field-issues [data-severity="warning"]')
    .filter({ hasText: "没有解锁条件，任务一开始就解锁并显示，显示条件不会生效。请至少勾选一个「解锁需要」。" });
  await unlock("ready").uncheck();
  assert.ok(await reveal("ready").isChecked());
  await warning.waitFor();
  await unlock("ready").check();
  await warning.waitFor({ state: "detached" });
  await form.getByPlaceholder("搜索标题或 ID").fill("supplies");
  await form.locator(".dependency-options button").first().click();
  assert.ok(await unlock("supplies").isChecked() && await reveal("supplies").isChecked());
  await reveal("supplies").uncheck();
  await unlock("ready").uncheck();
  assert.match(await summary.textContent(),/解锁：.*显示：/);
  await visibility.selectOption("visible");
  assert.equal(await form.locator(".dependency-checks").count(),0);
  await visibility.selectOption("hidden");
  assert.ok(!await unlock("ready").isChecked() && await reveal("ready").isChecked());
  await page.getByRole("button", {name:"玩家视角",exact:true}).click();
  const node = id => page.locator('[data-preview-quest="'+id+'"]');
  const state = status => page.locator('.package-node:has([data-preview-quest="hunter"]) [data-texture$="_'+status+'"]').first().waitFor();
  const detail = page.locator('[data-ui-control^="tzgq_detail_"]');
  const press = name => detail.getByRole("button",{name,exact:true}).click();
  const finish = async id => {
    await node(id).click();
    await press("立即检查");
    await press("领取奖励");
    await press("返回");
  };
  await node("ready").waitFor();
  assert.equal(await node("hunter").count(),0);
  await finish("ready");
  await state("locked");
  await node("hunter").click();
  await press("立即检查");
  assert.equal(await detail.getByRole("button",{name:"领取奖励"}).count(),0);
  await press("返回");
  await state("locked");
  await finish("supplies");
  await state("active");
} finally {
  await browser.close();
  await server.close();
}
