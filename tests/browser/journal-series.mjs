import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const mode of ["single", "board", "two"]) {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(12000);
    await skipStartupDialogs(page);
    await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const button = name => page.getByRole("button", { name, exact: true });
    await page.locator('.graph-embedded [data-quest="ready"]').waitFor();
    const download = page.waitForEvent("download");
    await page.keyboard.press("Control+S");
    const backup = JSON.parse(await readFile(await (await download).path(), "utf8"));
    if (mode === "two") backup.config.campaigns[1].progressMode = "solo";
    else backup.config.campaigns.splice(1);
    if (mode === "board") {
      const { titleKey, descriptionKey } = backup.config.campaigns[0].quests[0];
      backup.config.bounty = { titleKey: "tzgq.bounty.board", slots: 1, icon: "book",
        pools: [{ id: "pool", weight: 1, bounties: [{
          id: "hunt", titleKey, descriptionKey, icon: "book", weight: 1,
          conditions: [{ id: "check", type: "checkmark" }], rewards: [{ type: "xp", id: "xp", amount: 1, unit: "points" }],
        }] }] };
      backup.lang.zh_CN["tzgq.bounty.board"] = "悬赏榜";
      backup.lang.en_US["tzgq.bounty.board"] = "Bounties";
    }
    await page.keyboard.press("Control+O");
    await page.locator('dialog[open] input[type="file"]').setInputFiles({
      name: "journal.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
    });
    await button("导入").click();
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    await button("外观").click();
    await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
    await button("玩家视角").click();
    const book = page.locator(".journal-book");
    const title = book.locator("[data-journal-series]");
    await book.locator('[data-journal-quest="ready"]').waitFor();
    if (mode === "single") {
      assert.equal(await title.count(), 0);
      await book.locator(".journal-list > strong").waitFor();
    } else {
      const all = await title.innerText();
      await book.locator("[data-journal-ribbon]").first().click();
      assert.notEqual(await title.innerText(), all);
      await title.click();
      const dialog = page.locator("[data-journal-series-dialog]");
      await dialog.getByRole("button", { name: "返回" }).click();
      assert.notEqual(await title.innerText(), all);
      await title.click();
      const row = dialog.locator('[data-ui-control="modal_button_1"]');
      if (mode === "board") assert.match(await row.innerText(), /悬赏榜/);
      await row.getByRole("button").click();
      if (mode === "board") {
        await page.locator('[data-ui-control="tzgq_bounty_board"] [data-ui-control="close"]').click();
        await book.locator('[data-journal-quest="ready"]').waitFor();
      } else {
        await book.locator(`[data-journal-quest="${backup.config.campaigns[1].quests[0].id}"]`).waitFor();
      }
      assert.equal(await title.innerText(), all);
    }
    console.log(mode, "journal series passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
