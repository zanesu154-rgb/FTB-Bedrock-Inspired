import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const output = process.argv[2] ?? "tests/browser/screenshots";
await mkdir(output, { recursive: true });
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
    page.setDefaultTimeout(12500);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${port}${base}`);
    await page.evaluate(() => document.fonts.ready);
    if (process.env.TZGQ_RELEASE_ART === "1") {
      await page.locator('[data-quest="ready"] .node-icon[href$="/editor-art/items/book.png"]').waitFor();
    }
    await page.locator('[data-quest="supplies"] svg').click();
    const toolbar = page.locator(".entry-toolbar");
    await toolbar.waitFor();
    const rows = toolbar.locator(".entry-toolbar-row");
    assert.equal(await rows.count(), 2);
    await rows.first().locator("button").first().click();
    await page.locator('[data-entry-key^="conditions/"]').first().filter({ visible: true }).waitFor();
    const quantity = page.locator('[data-entry-key^="conditions/"]').first().getByLabel("数量", { exact: true });
    await quantity.fill("17");
    await quantity.press("Enter");
    await rows.first().getByRole("button", { name: /17 x/ }).waitFor();
    for (const [condition, invalid, valid] of [
      ["放置方块", "blaze_powder", "stone"],
      ["交互实体", "blaze", "villager_v2"],
    ]) {
      await toolbar.getByRole("button", { name: "添加条件" }).click();
      await page.getByRole("menuitem", { name: condition }).click();
      const dialog = page.getByRole("dialog", { name: /选择资源/ });
      const search = dialog.getByRole("textbox");
      await search.fill("minecraft:" + invalid);
      await dialog.getByText("没有匹配的资源").waitFor();
      await search.press("Enter");
      await search.fill("minecraft:" + valid);
      await dialog.getByRole("button", { name: new RegExp("minecraft:" + valid + "$") }).waitFor();
      await dialog.getByRole("button", { name: "取消" }).click();
    }
    await toolbar.getByRole("button", { name: "添加条件" }).click();
    await page.getByRole("menuitem", { name: /收集/ }).click();
    const picker = page.getByRole("dialog", { name: /选择资源/ });
    await picker.getByRole("textbox").fill("oak");
    const log = picker.getByRole("button", { name: "橡木原木 · minecraft:oak_log", exact: true });
    await log.click();
    await picker.getByRole("spinbutton", { name: "数量" }).fill("3");
    await picker.locator(".resource-selected img").evaluate(img => img.decode());
    if (process.env.TZGQ_RELEASE_ART === "1") assert.match(await picker.locator(".resource-selected img").getAttribute("src"), /editor-art\/blocks\/oak_log.png$/);
    await picker.getByRole("textbox").fill("");
    await page.screenshot({ path: join(output, "resource-picker.png"), animations: "disabled" });
    await picker.getByRole("button", { name: "确认" }).click();
    await rows.first().getByRole("button", { name: /3 x 橡木原木/ }).waitFor();
    await page.screenshot({ path: join(output, "entry-toolbar.png"), animations: "disabled" });
    await rows.first().getByRole("button", { name: /3 x 橡木原木/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "用作任务图标" }).waitFor();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    const quest = page.locator('[data-preview-quest="ready"]');
    if (process.env.TZGQ_RELEASE_ART === "1") {
      await quest.locator("..").locator('[data-texture="textures/tzgq/icons/book"]').waitFor();
    }
    await quest.click({ button: "right" });
    await page.getByRole("menuitem", { name: "可领取", exact: true }).click();
    const node = quest.locator("..");
    const frame = node.locator(':scope > [data-ui-control="frame"]');
    await frame.locator('xpath=self::*[contains(@data-texture, "_claimable")]').waitFor();
    await page.getByRole("button", { name: "编辑", exact: true }).hover();
    const hoverLayer = quest.locator(":scope > .json-ui-button-hover");
    const grownFrame = hoverLayer.locator('[data-ui-control="frame"]');
    const opacity = element => element.evaluate(node => getComputedStyle(node).opacity);
    assert.equal(await opacity(hoverLayer), "0");
    const normalBox = await frame.boundingBox();
    await quest.hover();
    await page.waitForFunction(element => getComputedStyle(element).opacity === "1", await hoverLayer.elementHandle());
    const grownBox = await grownFrame.boundingBox();
    assert.ok(grownBox.width > normalBox.width && grownBox.height > normalBox.height);
    assert.ok(grownBox.x <= normalBox.x + 1 && grownBox.y <= normalBox.y + 1);
    assert.ok(grownBox.x + grownBox.width + 1 >= normalBox.x + normalBox.width);
    assert.ok(grownBox.y + grownBox.height + 1 >= normalBox.y + normalBox.height);
    await page.getByRole("button", { name: "编辑", exact: true }).hover();
    await page.waitForFunction(element => getComputedStyle(element).opacity === "0", await hoverLayer.elementHandle());
    await quest.click({ button: "right" });
    await page.getByRole("menuitem", { name: "清除模拟" }).click();
    await frame.locator('xpath=self::*[contains(@data-texture, "_active")]').waitFor();

    await page.getByRole("button", { name: "编辑", exact: true }).click();
    const bounds = await page.locator(".graph-embedded").boundingBox();
    await page.mouse.click(bounds.x + bounds.width * .75, bounds.y + bounds.height * .3, { button: "right" });
    await page.getByRole("menuitem", { name: "新建任务" }).click();
    await page.getByRole("menuitem", { name: /收集/ }).click();
    await picker.getByRole("textbox").fill("minecraft:oak_log");
    await picker.getByRole("textbox").press("Enter");
    await page.locator('[data-quest="xiang_mu_yuan_mu"] svg').waitFor();
    await page.locator(".inspector-quest").getByRole("textbox", { name: "标题", exact: true }).waitFor();
    assert.equal(await page.locator(".inspector-quest").getByRole("textbox", { name: "标题", exact: true }).inputValue(), "橡木原木");
    // The long pinyin ID exceeds this sample campaign's dynamic-property key budget.
    await page.locator(".inspector-quest summary").filter({ hasText: /^技术/ }).click();
    const questId = page.locator('.inspector-quest [data-issue-field="id"]');
    await questId.fill("oak_icon");
    await questId.press("Tab");
    await page.locator('[data-quest="oak_icon"] svg').waitFor();
    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    const oak = page.locator('[data-preview-quest="oak_icon"]').locator("..");
    const expected = process.env.TZGQ_RELEASE_ART === "1" ? "textures/tzgq/icons/oak_log" : "textures/blocks/log_oak";
    await oak.locator(`[data-texture="${expected}"]`).waitFor();
    if (process.env.TZGQ_RELEASE_ART === "1") {
      const image = oak.locator(`[data-texture="${expected}"] image`);
      assert.equal(await image.evaluate(async svg => {
        const img = new Image();
        img.src = svg.getAttribute("href");
        await img.decode();
        return img.naturalWidth;
      }), 64);
    }
    await page.getByRole("button", { name: "导出附加包", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "导出 .mcaddon" });
    await dialog.getByText(/立体图标 \d+ 张，共 \d+ 字节/).waitFor();
    if (process.env.TZGQ_RELEASE_ART !== "1") await dialog.getByText("立体图标不可用，使用平面贴图").waitFor();

  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
