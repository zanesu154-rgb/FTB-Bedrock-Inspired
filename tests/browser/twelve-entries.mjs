import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// Up to twelve conditions and rewards in two rows (docs/spec/twelve-entries.md §4-§5).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
backup.config.schemaVersion = 2;
const quest = backup.config.campaigns[0].quests[0];
const items = ["apple", "bread", "carrot", "torch", "coal", "stick", "iron_ingot", "gold_ingot", "diamond", "emerald", "string", "bone"];
quest.conditions = items.map((id, i) => ({ id: "c" + i, type: "collect", itemId: "minecraft:" + id, count: i + 1 }));
quest.rewards = items.slice(0, 11).map((id, i) => ({ id: "r" + i, type: "item", itemId: "minecraft:" + id, count: i + 1 }));
try {
  for (const skin of ["btb", "adrift", "journal"]) {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator(".main-menu > summary").click();
    await page.getByRole("button", { name: "导入备份", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "导入备份" });
    await dialog.locator('input[type="file"]').setInputFiles({ name: "twelve.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...backup, skinId: skin })) });
    await dialog.getByRole("button", { name: "导入", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/twelve-${skin}-${name}.png` }); };
    await page.getByRole("button", { name: "外观", exact: true }).click();
    await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption(skin);
    await page.locator(`.graph-embedded [data-quest="${quest.id}"]`).click({ button: "right" });
    await page.getByRole("menuitem", { name: "打开详情", exact: true }).click();
    const editor = page.locator("[data-detail-editor]");
    await editor.waitFor();
    assert.equal(await editor.locator('[data-detail-entry^="conditions/"]').count(), 12);
    assert.equal(await editor.locator('[data-detail-add="conditions"]').count(), 0);
    assert.equal(await editor.locator('[data-detail-add="rewards"]').count(), 1);
    if (skin !== "journal") {
      await page.locator('[data-ui-control="reward_target_10"]').first().waitFor();
      // Each hotspot sits on its exported icon, in both rows and next to the "+".
      const close = async (entry, control) => {
        const a = await editor.locator(`[data-detail-entry="${entry}"]`).boundingBox();
        const b = await page.locator(`[data-ui-control="${control}"]`).first().boundingBox();
        assert.ok(Math.abs(a.x + a.width / 2 - b.x - b.width / 2) < 2 && Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 2, `${entry}: ${JSON.stringify([a, b])}`);
      };
      for (const i of [0, 5, 6, 10]) { await close("conditions/c" + i, "condition_target_" + i); await close("rewards/r" + i, "reward_target_" + i); }
    }
    await shot("edit");
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
