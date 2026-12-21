import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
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
  const button = name => page.getByRole("button", { name, exact: true });
  await page.locator('.graph-embedded [data-quest="ready"]').waitFor();

  const downloadPromise = page.waitForEvent("download");
  await page.keyboard.press("Control+S");
  const download = await downloadPromise;
  const backupPath = "/tmp/journal-editor-backup.json";
  await download.saveAs(backupPath);
  const backup = JSON.parse(await (await import("node:fs/promises")).readFile(backupPath, "utf8"));
  const campaign = backup.config.campaigns[0];
  const ready = campaign.quests.find(quest => quest.id === "ready");
  ready.rewards.push(
    { id: "dice", type: "random", pool: [
      { weight: 1, reward: { type: "item", itemId: "minecraft:torch", count: 1 } },
      { weight: 1, reward: { type: "xp", unit: "points", amount: 3 } },
    ] },
    { id: "pick", type: "choice", options: [
      { type: "item", itemId: "minecraft:torch", count: 1 },
      { type: "xp", unit: "points", amount: 2 },
    ] },
  );
  const otherCampaign = backup.config.campaigns.find(entry => entry.id !== campaign.id)?.id;
  if (!otherCampaign) throw new Error("expected a second campaign in the sample backup");
  await writeFile(backupPath, JSON.stringify(backup));

  await page.keyboard.press("Control+O");
  await page.locator('dialog[open] input[type="file"]').setInputFiles(backupPath);
  await page.locator("dialog[open]").getByRole("button", { name: "导入", exact: true }).click();
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  await page.locator('.graph-embedded [data-quest="ready"]').waitFor();

  await button("外观").click();
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
  await mkdir("/opt/cursor/artifacts", { recursive: true });
  await page.locator("body").screenshot({ path: "/opt/cursor/artifacts/journal-appearance.png" });

  await button("玩家视角").click();
  const book = page.locator(".package-viewport:not([inert]) .journal-book");
  await book.waitFor();
  await book.locator('[data-journal-quest="ready"]').click();
  await book.locator(".journal-inspect").click();
  await book.locator(".journal-claim").click();
  const dialog = book.locator("[data-journal-dialog] .journal-dialog");
  await dialog.waitFor();
  const style = await dialog.evaluate(el => {
    const computed = getComputedStyle(el);
    const text = getComputedStyle(el.querySelector("p"));
    return { width: computed.width, padding: computed.paddingTop, align: text.textAlign, wrap: text.whiteSpace };
  });
  assert.equal(style.width, "192px");
  assert.equal(style.padding, "8px");
  assert.equal(style.align, "left");
  assert.notEqual(style.wrap, "nowrap");
  await dialog.screenshot({ path: "/opt/cursor/artifacts/journal-confirm.png" });
  await book.locator("[data-journal-dialog] .journal-action").first().click();

  const reward = book.locator(".journal-rewards .journal-slot").first();
  assert.equal(await reward.getAttribute("title"), null);
  await reward.hover();
  const tip = book.locator(".journal-tip");
  await tip.waitFor();
  assert.ok((await tip.innerText()).length > 0);
  await tip.screenshot({ path: "/opt/cursor/artifacts/journal-tooltip.png" });

  await book.locator(".journal-rewards .journal-slot").nth(2).click();
  const lottery = page.locator(".journal-reward-dialog");
  await lottery.waitFor();
  await lottery.screenshot({ path: "/opt/cursor/artifacts/journal-lottery.png" });
  await lottery.getByRole("button", { name: "抽奖", exact: true }).click();
  await lottery.getByRole("button", { name: "点击跳过", exact: true }).click();
  await lottery.getByRole("button", { name: "好的", exact: true }).click();
  await lottery.waitFor({ state: "hidden" });

  await book.locator(".journal-rewards .journal-slot").nth(3).click();
  const choice = page.locator(".journal-reward-dialog");
  await choice.waitFor();
  await choice.getByRole("button", { name: "返回", exact: true }).click();
  await choice.waitFor({ state: "hidden" });

  await book.locator("[data-journal-series]").click();
  const series = book.locator("[data-journal-series-dialog]");
  await series.waitFor();
  assert.match(await series.innerText(), /选择任务系列/);
  assert.equal(await series.locator(".journal-series-current").innerText(), "<");
  assert.equal(await series.locator(".journal-series-current").evaluate(el => getComputedStyle(el).color), "rgb(91, 140, 58)");
  await series.screenshot({ path: "/opt/cursor/artifacts/journal-series.png" });
  const other = series.locator(`[data-journal-campaign="${otherCampaign}"]`);
  if (await other.isDisabled()) {
    assert.equal(await other.locator(".journal-series-faded").count(), 1);
    await series.getByRole("button", { name: "返回", exact: true }).click();
  } else await other.click();
  await book.locator("[data-journal-series-dialog]").waitFor({ state: "hidden" });
} finally {
  await browser.close();
  await server.close();
}
