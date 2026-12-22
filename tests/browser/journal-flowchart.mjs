import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1600, height: 980 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(20000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('.graph-embedded [data-quest="ready"]').waitFor();
  const download = page.waitForEvent("download");
  await page.keyboard.press("Control+S");
  const backup = JSON.parse(await readFile(await (await download).path(), "utf8"));
  backup.skinId = "journal";
  const { config } = backup;
  // Reflow the stock wide comparison page without deleting nodes or changing dependencies.
  const campaign = config.campaigns[0];
  const demo = campaign.chapters[0].pages.find(p => p.id === "layout_demo");
  Object.assign(demo, { width: 312, height: 300 });
  for (const quest of campaign.quests.filter(q => q.pageId === demo.id)) {
    const [, row, col] = quest.id.split("_");
    if (!col) Object.assign(quest, { x: 282, y: row === "up" ? 30 : 126 });
    else {
      const [left, pitch, y] = { 1: [30, 42, 78], 2: [30, 36, 180], 3: [48, 42, 258] }[row];
      Object.assign(quest, { x: left + (Number(col) - 1) * pitch, y });
    }
  }
  await page.keyboard.press("Control+O");
  await page.locator('dialog[open] input[type="file"]').setInputFiles({
    name: "journal-flow.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.locator("dialog[open]").getByRole("button", { name: "导入", exact: true }).click();
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  await page.locator('[data-quest="ready"] [data-journal-node]').waitFor();
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  const port = page.locator(".package-viewport:not([inert])");
  const book = port.locator(".journal-book");
  const dialog = port.locator(".journal-flow-dialog");
  const node = id => dialog.locator(`[data-flow-quest="${id}"]`);
  const capture = async name => {
    if (!process.argv[2]) return;
    await mkdir(process.argv[2], { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await port.screenshot({ path: process.argv[2] + "/" + name + ".png" });
  };
  await book.locator('[data-journal-quest="ready"]').click();
  await book.locator(".journal-flow-open").click();
  await node("ready").waitFor();
  await capture("multi");
  await dialog.locator(".journal-flow-next").click();
  await node("demo_3_6").waitFor();
  assert.equal(await node("ready").count(), 0);
  const scroll = dialog.locator(".preview-game-port");
  await scroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert.ok(await scroll.evaluate(el => el.scrollTop > 0));
  await capture("scroll");
  await dialog.locator(".journal-flow-prev").click();
  await node("ready").waitFor();
  await dialog.locator('[data-flow-ribbon="beyond"]').click();
  await node("nether").waitFor();
  assert.equal(await dialog.locator(".journal-flow-prev, .journal-flow-next").count(), 0);
  await capture("single");
  await node("nether").click();
  await dialog.waitFor({ state: "hidden" });
  await book.locator('[data-journal-detail="nether"]').waitFor();
  await book.locator('[data-journal-quest="nether"][aria-pressed=true]').waitFor();
  await book.locator(".journal-flow-open").click();
  await node("nether").waitFor();
  await dialog.locator(".journal-flow-close").click();
  await dialog.waitFor({ state: "hidden" });
  await book.locator('[data-journal-detail="nether"]').waitFor();
} finally {
  await browser.close();
  await server.close();
}
