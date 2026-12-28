import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// Editing a bounty board in the preview (docs/spec/bounty-signs.md §4), in the default skin, BTB and Blueprint.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const skin of ["adrift", "btb", "blueprint"]) {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator(".package-shell").waitFor();
    if (skin !== "adrift") {
      await page.getByRole("button", { name: "外观", exact: true }).click();
      await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption(skin);
    }
    await page.locator("#tree-panel").getByRole("button", { name: "悬赏榜", exact: true }).click();
    await page.getByRole("button", { name: "启用悬赏榜" }).click();

    const list = page.locator(".board-list");
    if (skin === "adrift") await page.locator('[data-ui-control="close"] [data-ui-control="icon"][data-texture="textures/tzgq/start_close"]').waitFor();
    const cards = list.locator(".board-card");
    const editor = page.locator("[data-detail-editor]");
    await cards.first().waitFor();
    assert.equal(await cards.count(), 1);

    // A sign opens its bounty, whose title is edited in place.
    await cards.first().getByRole("button").first().click();
    await editor.getByRole("button", { name: "编辑标题", exact: true }).click();
    await editor.getByRole("textbox").fill("清理丧尸");
    await editor.getByRole("textbox").press("Enter");
    await page.locator("[data-bounty].active", { hasText: "清理丧尸" }).waitFor();
    await editor.locator('[data-detail-add="rewards"]').waitFor();
    // Its other settings are in the menu beside the sign.
    await editor.locator(".detail-edit-menu").click();
    await page.getByRole("dialog", { name: "悬赏设置" }).getByRole("combobox", { name: "稀有度" }).selectOption("epic");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await editor.waitFor({ state: "detached" });
    await cards.first().locator(skin === "blueprint" ? '[data-ui-control="rarity_epic"]' : '[data-texture$="mangrove_no_chains"]').first().waitFor();
    await cards.first().getByText("清理丧尸", { exact: true }).first().waitFor();

    // "+" adds a bounty and opens it.
    await list.getByRole("button", { name: "添加悬赏", exact: true }).click();
    await editor.waitFor();
    await page.keyboard.press("Escape");
    await editor.waitFor({ state: "detached" });
    assert.equal(await cards.count(), 2);

    // The menu copies and deletes; the copy has texts of its own.
    await cards.first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "复制", exact: true }).click();
    assert.equal(await cards.count(), 3);
    assert.equal(await cards.nth(1).getAttribute("data-selected"), "true");
    await cards.nth(1).getByRole("button").first().click();
    await editor.getByRole("button", { name: "编辑标题", exact: true }).click();
    await editor.getByRole("textbox").fill("第二张告示");
    await editor.getByRole("textbox").press("Enter");
    await page.keyboard.press("Escape");
    await editor.waitFor({ state: "detached" });
    await page.locator("#tree-panel [data-bounty]", { hasText: "清理丧尸" }).waitFor();
    await page.locator("#tree-panel [data-bounty]", { hasText: "第二张告示" }).waitFor();
    await cards.nth(2).click({ button: "right" });
    await page.getByRole("menuitem", { name: "删除", exact: true }).click();
    assert.equal(await cards.count(), 2);

    // The bounty list and the board select together.
    await page.locator("#tree-panel [data-bounty]").first().click();
    assert.equal(await cards.first().getAttribute("data-selected"), "true");
    assert.equal(await editor.count(), 0);

    // The board's own values open their settings.
    const spot = name => page.locator(`.board-hotspot[aria-label="${name}"]`);
    await spot("刷新时间").click();
    const refresh = page.getByRole("dialog", { name: "刷新时间" });
    await refresh.getByRole("spinbutton", { name: "刷新（游戏分钟）" }).fill("12");
    await page.locator('[data-ui-control="refresh_time"]', { hasText: "12m" }).waitFor();
    await page.keyboard.press("Escape");
    await refresh.waitFor({ state: "detached" });
    if (skin === "blueprint") {
      await spot("同时接取上限").click();
      const limit = page.getByRole("dialog", { name: "同时接取上限" });
      await limit.getByRole("spinbutton").fill("3");
      await page.locator('[data-ui-control="accepted"]', { hasText: "0/3" }).waitFor();
      await page.keyboard.press("Escape");
      await limit.waitFor({ state: "detached" });
      // Without signs there is no wood to choose; the exclamation mark stays.
      assert.equal(await page.getByRole("combobox", { name: "告示牌材质", exact: true }).count(), 0);
      assert.equal(await page.getByRole("checkbox", { name: "通缉", exact: true }).count(), 1);
    }
    await spot("刷新悬赏花费").first().click();
    await page.getByRole("dialog", { name: "刷新悬赏花费" }).getByRole("combobox", { name: "刷新悬赏花费" }).selectOption("xp");
    await page.keyboard.press("Escape");
    await page.locator('[data-ui-control="reroll"]').waitFor();
    assert.equal(await page.locator(".board-missing").count(), 0);

    // The player view draws bounties again; the default skin's back button leaves the board.
    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    await list.waitFor({ state: "detached" });
    const board = page.locator('[data-ui-control="tzgq_bounty_board"]');
    await board.locator('[data-ui-control="bounty_slot_1"]').waitFor();
    if (skin === "adrift") {
      await board.getByRole("button", { name: "返回", exact: true }).click();
      await board.waitFor({ state: "detached" });
    }
    assert.deepEqual(errors, []);
    console.log(`${skin} board editing passed`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
