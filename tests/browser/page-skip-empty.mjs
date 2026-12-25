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
  const [first, second] = campaign.quests;
  first.rewards = second.rewards;
  const pages = campaign.chapters[0].pages;
  pages[0].edges = [];
  pages.splice(1, 0, { id: "middle", width: 158, height: 120, skipWhenEmpty: true });
  second.pageId = "middle";
  pages.push({ id: "last", width: 158, height: 120 });
  campaign.quests[2].pageId = "last";
  for (const entry of pages) entry.skipWhenEmpty = true;
  for (const quest of campaign.quests) {
    if (quest.chapterId === "start") quest.visibility = "hidden";
  }
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator(".main-menu > summary").click();
  await page.getByRole("button", { name: "导入备份", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "导入备份" });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "progress.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
  });
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  const picker = page.locator(".page-choice select");
  const edit = () => page.getByRole("button", {name:"编辑",exact:true}).click();
  const player = () => page.getByRole("button", {name:"玩家视角",exact:true}).click();
  const options = () => picker.locator("option").allTextContents();
  const turn = name => page.locator('[data-ui-control="footer"]').getByRole("button",{name,exact:true}).click();
  const current = id => page.waitForFunction(id => document.querySelector(".page-choice select")?.value === id, id);
  await picker.selectOption("middle");
  await page.locator('[data-quest="supplies"] svg').first().waitFor();
  await player();
  await current("route");
  assert.deepEqual(await options(), ["route","layout_demo"]);
  await turn("下一页");
  await current("layout_demo");
  const footer = page.locator('[data-ui-control="footer"]');
  await footer.getByRole("button",{name:"上一页",exact:true}).waitFor();
  assert.equal(await footer.getByRole("button",{name:"下一页",exact:true}).count(),0);
  await turn("上一页");
  await current("route");
  await page.locator('[data-preview-quest="ready"]').click();
  const press = name => page.locator('[data-ui-control^="tzgq_detail_"]').getByRole("button",{name,exact:true}).click();
  await press("立即检查");
  await press("领取奖励");
  await press("返回");
  assert.deepEqual(await options(), ["route","middle","layout_demo","last"]);
  await turn("下一页");
  await current("middle");
  await page.locator('[data-preview-quest="supplies"]').waitFor();
  await page.getByRole("button",{name:"重置模拟"}).click();
  await current("route");
  await page.getByLabel("模拟进度").selectOption("locked");
  await page.waitForFunction(() => document.querySelectorAll(".page-choice option").length === 1);
  assert.deepEqual(await options(), ["route"]);
  await footer.getByRole("button",{name:"下一页",exact:true}).waitFor({state:"hidden"});
  await page.getByLabel("模拟进度").selectOption("derived");
  await edit();
  await picker.selectOption("middle");
  await page.locator('[data-quest="supplies"] svg').first().waitFor();
  await page.locator(".tree-entry").filter({hasText:"middle"}).first().click();
  const toggle = page.getByRole("switch",{name:"没有可见任务时跳过此页"});
  assert.ok(await toggle.isChecked());
  await toggle.click();
  await player();
  await current("middle");
  assert.equal((await options()).length,3);
} finally {
  await browser.close();
  await server.close();
}
