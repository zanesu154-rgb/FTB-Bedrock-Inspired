import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1600, height: 1600 } });
    page.setDefaultTimeout(5000);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${port}${base}`);
    await page.locator('[data-quest="supplies"] svg').click();
    const form = page.locator(".inspector-quest");
    await form.locator("summary").filter({ hasText: /^外观/ }).click();
    const input = form.locator('[data-issue-field="icon"]');
    async function commit(field, value) {
      await field.fill(value);
      await field.press("Enter");
    }
    const initial = await input.inputValue();
    await commit(input, "minecraft:torch, book, minecraft:torch");
    const pair = "minecraft:torch, book";
    assert.equal(await input.inputValue(), pair);
    await page.keyboard.press("Control+z");
    assert.equal(await input.inputValue(), initial);
    await page.keyboard.press("Control+Shift+z");
    assert.equal(await input.inputValue(), pair);
    await commit(input, "book, bad id");
    assert.equal(await input.inputValue(), pair);
    await form.getByText(/第 2 项.*bad id/).waitFor();
    await form.locator('[data-tour="icon-picker"]').click();
    const dialog = page.getByRole("dialog", { name: "选择图标" });
    const search = dialog.getByLabel("搜索图标");
    await search.fill("minecraft:torch");
    assert.equal(await dialog.locator('[title="minecraft:torch"]').getAttribute("aria-pressed"), "true");
    await search.fill("minecraft:diamond");
    await dialog.locator('[title="minecraft:diamond"]').click();
    await dialog.getByRole("button", { name: "确认" }).click();
    assert.equal(await input.inputValue(), pair + ", minecraft:diamond");
    const ids = Array.from({ length: 17 }, (_, i) => "custom:item_" + i);
    await commit(input, ids.join(","));
    assert.equal(await input.inputValue(), ids.slice(0, 16).join(", "));
    await form.getByText(/轮播最多 16 帧/).waitFor();
    await commit(input, "book");
    assert.equal(await input.inputValue(), "book");
    await page.locator('[data-quest="supplies"] svg').dblclick();
    await page.locator('[data-tour="detail-edit"]').click();
    const quick = page.locator('.detail-popover [data-issue-field="icon"]');
    assert.equal(await quick.inputValue(), "book");
    await commit(quick, "wood, fire");
    assert.equal(await quick.inputValue(), "wood, fire");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    assert.equal(await input.inputValue(), "wood, fire");
    const chapters = page.locator(".tree-campaign > .tree-children > div > .tree-entry");
    const icons = page.locator('.prop input[aria-label="章节图标"]');
    for (let i = 0; i < 3; i++) {
      await chapters.nth(i).click();
      assert.equal(await icons.count(), 1, "chapter " + (i + 1));
    }
    await page.locator('[data-tour="bounty"]').click();
    assert.equal(await icons.count(), 0, "bounty board");
    await chapters.first().click();
    const chapter = page.getByLabel("章节图标", { exact: true });
    const previous = await chapter.inputValue();
    await commit(chapter, pair);
    assert.equal(await chapter.inputValue(), previous);
    await page.getByText("此处只支持单个图标").waitFor();
    // Chapters pick their icon like quests do.
    await page.locator(".prop .appearance-icon").locator('[data-tour="icon-picker"]').click();
    await page.locator('[data-tour="icon-search"]').fill("diamond");
    await page.locator('[data-tour="icon-result"]').first().click();
    assert.match(await chapter.inputValue(), /diamond/);
  } finally { await browser.close(); }
} finally { await server.close(); }
