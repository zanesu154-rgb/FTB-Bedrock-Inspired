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
  backup.view.preview = "claimable";
  const quest = backup.config.campaigns[0].quests.find(entry => entry.id === "ready");
  const reward = { type: "bundle", textKey: "test.kit", rarity: "rare", items: [
    { itemId: "minecraft:diamond", count: 2 }, { itemId: "minecraft:apple", count: "3-6" },
  ] };
  backup.lang.zh_CN[reward.textKey] = "战士礼包";
  backup.lang.en_US[reward.textKey] = "Warrior kit";
  quest.rewards = [{ id: "draw", type: "random", pool: [{ reward, weight: 1 }] }];
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator(".main-menu > summary").click();
  await page.getByRole("button", { name: "导入备份", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "导入备份" });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "bundle.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
  });
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await page.locator('[data-preview-quest="ready"]').click();
  const target = page.locator('[data-ui-control="reward_target_0"] button');
  await target.hover();
  const text = "战士礼包\n钻石 ×2\n苹果 ×3–6";
  assert.ok((await target.locator(".preview-tooltip").textContent()).includes(text));
  await target.click();
  const strip = page.locator('[data-ui-control="idle_strip"]');
  await strip.evaluate(node => {
    const [animation] = node.getAnimations();
    animation.pause();
    animation.currentTime = 0;
  });
  await strip.locator('[data-ui-control="idle_bundle_3"]').hover();
  // The tooltip must escape the masked strip to show all rows.
  const tip = page.locator('[data-ui-control="dialog"] > .json-ui-control > .preview-tooltip');
  assert.equal(await tip.textContent(), text);
  assert.ok((await tip.boundingBox()).height > (await strip.boundingBox()).height);
  await page.getByRole("button", { name: "抽奖", exact: true }).click();
  await page.locator('[data-ui-control="spinning"] button').click();
  const winner = page.locator('[data-ui-control="won_bundle_0"] button');
  await winner.hover();
  assert.equal(await winner.locator(".preview-tooltip").textContent(), text);
  assert.equal(await page.locator('[data-ui-control="lottery_text_0"]').textContent(), "战士礼包");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
