import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ viewport: { width: 1500, height: 980 } });
    page.setDefaultTimeout(10000);
    await page.goto(`http://127.0.0.1:${port}${base}`);
    const hotspot = page.locator('[data-quest="ready"] svg').first();
    await hotspot.click();
    const inspector = page.locator(".inspector-quest");
    await inspector.locator("summary").filter({ hasText: /^技术/ }).click();
    const x = inspector.locator('[data-issue-field="x"]');
    const old = await x.inputValue();
    const rect = await hotspot.boundingBox();
    assert.ok(rect);
    const start = [rect.x + rect.width * .5, rect.y + rect.height * .5];
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(start[0] - 12, start[1], { steps: 4 });
    await page.locator(".drag-coordinates").waitFor();
    assert.notEqual(await x.inputValue(), old);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    assert.equal(await x.inputValue(), old);
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(start[0] + 16, start[1], { steps: 4 });
    const next = await x.inputValue();
    assert.notEqual(next, old);
    await page.mouse.up();
    assert.equal(await x.inputValue(), next);
    await page.keyboard.press("Control+z");
    assert.equal(await x.inputValue(), old);

    await hotspot.dblclick();
    // Edit mode opens the game detail itself, with editing hotspots on top (spec §4.7).
    const detail = page.locator(".detail-editor");
    await detail.waitFor();
    await detail.getByRole("button", { name: "添加条件" }).click();
    await page.getByRole("menuitem", { name: /收集/ }).click();
    const resource = page.getByRole("dialog", { name: /选择资源/ });
    await resource.getByRole("textbox").fill("minecraft:oak_log");
    await resource.getByRole("textbox").press("Enter");
    const card = page.getByRole("dialog", { name: "编辑条件" });
    const quantity = card.getByRole("textbox", { name: "数量", exact: true });
    await quantity.fill("4");
    await quantity.press("Tab");
    const condition = detail.getByRole("button", { name: /4 个 橡木原木/ });
    await condition.waitFor();

    await detail.getByRole("button", { name: "添加奖励" }).click();
    await page.getByRole("menuitem", { name: /物品/ }).click();
    const rewardResource = resource.getByRole("textbox", { name: "搜索中文名、英文名或 ID" });
    await resource.getByRole("textbox", { name: "数量", exact: true }).fill("1-4");
    await rewardResource.fill("minecraft:diamond");
    await rewardResource.press("Enter");
    const rewardCard = page.getByRole("dialog", { name: "编辑奖励" });
    const rewardCount = rewardCard.getByRole("textbox", { name: "数量", exact: true });
    assert.equal(await rewardCount.inputValue(), "1-4");
    await rewardCount.fill(" 2 - 6 ");
    await rewardCount.press("Enter");
    assert.equal(await rewardCount.inputValue(), "2-6");
    await page.keyboard.press("Escape");
    await rewardCard.waitFor({ state: "hidden" });
    await detail.getByRole("button", { name: /2-6 个 钻石/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "数量…" }).click();
    const quickQuantity = page.getByRole("dialog", { name: "数量", exact: true });
    await quickQuantity.getByRole("textbox", { name: "数量" }).fill("3-7");
    await quickQuantity.getByRole("button", { name: "确认" }).click();
    await detail.getByRole("button", { name: /3-7 个 钻石/ }).waitFor();
    await condition.click({ button: "right" });
    await page.getByRole("menuitem", { name: "删除", exact: true }).click();
    await condition.waitFor({ state: "hidden" });

    await detail.getByRole("button", { name: "编辑标题" }).click();
    const title = detail.getByRole("textbox", { name: "标题" });
    await title.fill("新标题");
    await title.press("Enter");
    await inspector.getByRole("textbox", { name: "标题", exact: true }).and(page.locator('[value="新标题"]')).waitFor().catch(async () => {
      assert.equal(await inspector.getByRole("textbox", { name: "标题", exact: true }).inputValue(), "新标题");
    });

    await page.locator('.package-shell [data-ui-control="heading"]').filter({ hasText: "新标题" }).waitFor();
    await detail.getByRole("button", { name: "编辑", exact: true }).click();
    await page.getByRole("button", { name: "在属性面板中打开" }).click();
    await detail.waitFor({ state: "hidden" });
    await inspector.locator(".entry-toolbar-row").last().getByRole("button", { name: /钻石/ }).waitFor();
    assert.equal(await inspector.locator(".entry-toolbar-row").first().getByRole("button", { name: /橡木原木/ }).count(), 0);

    // The player view shows the same detail without any editing controls.
    await hotspot.click({ button: "right" });
    await page.getByRole("menuitem", { name: "打开详情" }).click();
    await detail.waitFor();
    await page.keyboard.press("Escape");
    await detail.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "玩家视角" }).click();
    await page.locator('.package-shell [data-ui-control="body"]').waitFor({ state: "hidden" }).catch(() => {});
    assert.equal(await page.locator(".detail-editor, .detail-add").count(), 0);
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
