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
  const options = ["enchanted_golden_apple", "netherite_chestplate", "diamond_horse_armor", "polished_blackstone_brick_stairs"];
  const items = ["附魔金苹果", "下界合金胸甲", "钻石马铠", "磨制黑石砖楼梯"];
  ready.conditions.push({ id: "extra", type: "collect", itemId: "minecraft:diamond", count: 8 });
  ready.rewards.push(
    { id: "dice", type: "random", pool: [
      { weight: 1, reward: { type: "item", itemId: "minecraft:torch", count: 1 } },
      { weight: 1, reward: { type: "xp", unit: "points", amount: 3 } },
    ] },
    { id: "pick", type: "choice", options: options.map((item, index) => ({
      type: "item", itemId: "minecraft:" + item, count: index + 2,
    })) },
    { id: "instant", type: "random", animation: false, pool: [
      { weight: 1, reward: { type: "item", itemId: "minecraft:torch", count: 1 } },
      { weight: 1, reward: { type: "xp", unit: "points", amount: 3 } },
    ] },
  );
  const otherCampaign = backup.config.campaigns.find(entry => entry.id !== campaign.id)?.id;
  if (!otherCampaign) throw new Error("expected a second campaign in the sample backup");
  // This test exercises "Check now", which the flowchart entry replaces when enabled.
  backup.config.journalFlowchart = false;
  await writeFile(backupPath, JSON.stringify(backup));

  await page.keyboard.press("Control+O");
  await page.locator('dialog[open] input[type="file"]').setInputFiles(backupPath);
  await page.locator("dialog[open]").getByRole("button", { name: "导入", exact: true }).click();
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  await page.locator('.graph-embedded [data-quest="ready"]').waitFor();

  await button("外观").click();
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
  await mkdir("/tmp/journal-editor-artifacts", { recursive: true });
  await page.locator("body").screenshot({ path: "/tmp/journal-editor-artifacts/journal-appearance.png" });

  await button("玩家视角").click();
  const book = page.locator(".package-viewport:not([inert]) .journal-book");
  await book.waitFor();
  await book.locator('[data-journal-quest="ready"]').click();
  const rows = await book.locator(".journal-condition").evaluateAll(elements => elements.map(row => {
    const box = row.getBoundingClientRect();
    const scale = box.height / row.offsetHeight;
    const measure = selector => {
      const rect = row.querySelector(selector).getBoundingClientRect();
      return [Math.round((rect.x - box.x) / scale), Math.round((rect.y - box.y) / scale), Math.round(rect.height / scale)];
    };
    return [row.offsetHeight, measure(".journal-slot"), measure(".journal-condition-name"), measure(".journal-progress"), measure("button")];
  }));
  assert.equal(rows.length, 2);
  for (const [height, slot, name, progress, action] of rows) {
    assert.equal(height, 23);
    assert.deepEqual(slot, [0, 2, 18]);
    assert.deepEqual(name, [22, 0, 10]);
    assert.equal(progress[1], 12);
    assert.equal(action[1], 12);
  }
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
  await dialog.screenshot({ path: "/tmp/journal-editor-artifacts/journal-confirm.png" });
  await book.locator("[data-journal-dialog] .journal-action").first().click();

  const reward = book.locator(".journal-rewards .journal-slot").first();
  assert.equal(await reward.getAttribute("title"), null);
  await reward.hover();
  const tip = book.locator(".journal-tip");
  await tip.waitFor();
  assert.ok((await tip.innerText()).length > 0);
  await tip.screenshot({ path: "/tmp/journal-editor-artifacts/journal-tooltip.png" });

  const slots = book.locator(".journal-rewards .journal-slot");
  await slots.nth(4).click();
  await dialog.waitFor();
  assert.equal(await page.locator(".journal-reward-dialog").count(), 0);
  await dialog.getByRole("button", { name: "返回" }).click();
  await slots.nth(2).click();
  const lottery = page.locator(".journal-reward-dialog");
  await lottery.waitFor();
  const title = lottery.locator('[data-ui-control="lottery_text_title"]');
  assert.match(await title.innerText(), /2/);
  assert.equal(await title.evaluate(el => getComputedStyle(el).color), "rgb(168, 106, 0)");
  assert.equal(await title.locator("span").count(), 0);
  await lottery.getByRole("button", { name: "抽奖", exact: true }).click();
  await page.waitForTimeout(200);
  await lottery.screenshot({ path: "/tmp/journal-editor-artifacts/journal-lottery.png" });
  await lottery.getByRole("button", { name: "点击跳过", exact: true }).click();
  await lottery.getByRole("button", { name: "好的", exact: true }).click();
  await lottery.waitFor({ state: "hidden" });

  const pick = slots.nth(3);
  await pick.hover();
  await tip.waitFor();
  assert.deepEqual((await tip.locator(":scope > span").allTextContents()).slice(1, 5),
    items.map((name, i) => `- ${i + 2} × ${name}`));
  const badge = await pick.evaluate(el => {
    const style = getComputedStyle(el, "::after");
    return [style.width, style.height, style.left, style.top, style.visibility];
  });
  assert.deepEqual(badge, ["7px", "7px", "12px", "12px", "visible"]);
  await pick.click();
  const choice = page.locator(".journal-reward-dialog");
  await choice.waitFor();
  const back = choice.getByRole("button", { name: "返回", exact: true });
  await back.hover();
  const cancel = choice.locator('[data-ui-control="cancel"]');
  assert.equal(await cancel.locator(".caption").innerText(), "返回");
  assert.equal(await cancel.locator(".face").getAttribute("data-texture"), "textures/tzgq/journal/journal_button_default");
  await page.mouse.down();
  assert.ok(await cancel.evaluate(el => {
    const caption = getComputedStyle(el.querySelector(".caption"));
    const press = getComputedStyle(el.querySelector(".press"));
    return Number(caption.zIndex) > Number(press.zIndex) && caption.color === "rgb(59, 43, 33)" &&
      [".face", ".json-ui-button-hover", ".json-ui-button-pressed"].every(selector => getComputedStyle(el.querySelector(selector)).opacity === "1");
  }));
  await page.mouse.up();
  await choice.waitFor({ state: "hidden" });
  assert.notEqual(await pick.getAttribute("data-done"), "true");
  await pick.click();
  const dialogRect = await choice.locator('[data-ui-control="dialog"]').boundingBox();
  const targets = choice.locator('[data-ui-control^="option_target_"]');
  assert.equal(await targets.count(), 4);
  const boxes = await Promise.all((await targets.all()).map(target => target.boundingBox()));
  assert.ok(boxes.every((b, i) => i === 0 || b.x >= boxes[i-1].x + boxes[i-1].width));
  assert.ok(Math.abs(boxes[0].x + boxes[3].x + boxes[3].width - 2 * dialogRect.x - dialogRect.width) < 1);
  for (const item of items) {
    const target = choice.getByRole("button", { name: new RegExp(item) });
    await target.hover();
    const icon = await target.boundingBox();
    const tooltip = await target.locator(".preview-tooltip").boundingBox();
    assert.equal(await target.locator(".preview-tooltip > div").first().evaluate(el => getComputedStyle(el).color), "rgb(255, 255, 255)");
    assert.ok(tooltip.y >= icon.y + icon.height || tooltip.y + tooltip.height <= icon.y);
    if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/choice.png` });
    assert.ok(tooltip.x < icon.x + icon.width && tooltip.x + tooltip.width > icon.x);
  }
  await choice.getByRole("button", { name: /磨制黑石砖楼梯/ }).click();
  await choice.waitFor({ state: "hidden" });
  assert.equal(await pick.getAttribute("data-done"), "true");
  assert.notEqual(await reward.getAttribute("data-done"), "true");
  await pick.click();
  await choice.waitFor({ state: "hidden" });

  await book.locator("[data-journal-series]").click();
  const series = page.locator("[data-journal-series-dialog]");
  await series.waitFor();
  assert.match(await series.innerText(), /选择任务系列/);
  assert.match(await series.innerText(), /</);
  await series.screenshot({ path: "/tmp/journal-editor-artifacts/journal-series.png" });
  await series.getByRole("button", { name: "返回", exact: true }).click();
  await page.locator("[data-journal-series-dialog]").waitFor({ state: "hidden" });
} finally {
  await browser.close();
  await server.close();
}
