import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const TARGET_TYPES = [
  "收集",
  "击杀",
  "破坏方块",
  "放置方块",
  "交互实体",
  "使用物品",
  "到达维度",
  "到达群系",
  "到达区域",
];

const DIRECT_TYPES_WITH_INPUT = [
  "到达高度",
  "拥有标签",
  "计分板分数",
  "外部信号",
];

const RIGHT_CLICK_FIVE_TYPES = [
  "到达高度",
  "到达区域",
  "拥有标签",
  "计分板分数",
  "外部信号",
];

const ALL_TYPES = [...TARGET_TYPES, ...DIRECT_TYPES_WITH_INPUT, "手动勾选"];

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
    page.setDefaultTimeout(10000);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${port}${base}`);
    await page.evaluate(() => document.fonts.ready);

    // 1. Test adding all 14 condition types via "添加条件" in EntryToolbar.
    await page.locator('[data-quest="supplies"] svg').click();
    const toolbar = page.locator(".entry-toolbar");
    await toolbar.waitFor();
    const condRow = toolbar.locator(".entry-toolbar-row").first();
    const condCards = page.locator('[data-entry-key^="conditions/"]');
    let expectedCount = await condRow.locator(".entry-toolbar-icons > button:not(.entry-toolbar-add)").count();
    assert.ok(expectedCount >= 1, "expected sample quest to start with at least 1 condition");

    for (const label of ALL_TYPES) {
      if (expectedCount === 12) {
        // A quest holds twelve conditions: a full row shows the count in place of "+".
        assert.equal(await condRow.locator(".entry-toolbar-add").count(), 0);
        assert.equal(await condRow.locator(".entry-toolbar-full").innerText(), "12/12");
        await condRow.locator(".entry-toolbar-icons > button").first().click({ button: "right" });
        assert.ok(await page.getByRole("menuitem", { name: "复制", exact: true }).isDisabled());
        await page.getByRole("menuitem", { name: "删除", exact: true }).click();
        await condRow.locator(".entry-toolbar-add").waitFor();
        expectedCount -= 1;
      }
      await toolbar.getByRole("button", { name: "添加条件" }).click();
      await page.getByRole("menuitem", { name: label, exact: true }).click();
      if (TARGET_TYPES.includes(label)) {
        const picker = page.getByRole("dialog", { name: /选择资源/ });
        await picker.waitFor();
        await picker.getByRole("button", { name: "确认" }).click();
        await picker.waitFor({ state: "hidden" });
      }
      expectedCount += 1;
      try {
        await page.waitForFunction(
          n => document.querySelectorAll('.entry-toolbar-row:first-child .entry-toolbar-icons > button:not(.entry-toolbar-add)').length === n,
          expectedCount,
          { timeout: 3000 },
        );
      } catch {
        const actual = await condRow.locator(".entry-toolbar-icons > button:not(.entry-toolbar-add)").count();
        throw new Error(`Condition count did not reach ${expectedCount} after adding "${label}" (actual: ${actual})`);
      }
      assert.equal(await condCards.count(), expectedCount, `condition card count after adding ${label}`);

      if (label === "收集") {
        const card = condCards.last();
        const family = card.locator(".any-of-fields select");
        const same = card.getByRole("checkbox", { name: "只能用同一种物品凑齐" });
        assert.equal(await same.count(), 0);
        await family.selectOption("logs");
        await same.check();
        assert.match(await card.locator(".entry-summary").innerText(), /同一种/);
        await family.selectOption("");
        assert.equal(await same.count(), 0);
        await family.selectOption("logs");
        assert.equal(await same.isChecked(), false);
      }

      if (DIRECT_TYPES_WITH_INPUT.includes(label)) {
        // Newly appended non-target condition card should auto-expand <details> and focus its first input.
        const focusedInfo = await page.evaluate(() => {
          const el = document.activeElement;
          const card = el?.closest('[data-entry-key^="conditions/"]');
          const details = card?.closest("details");
          return {
            tag: el?.tagName ?? "",
            inCard: Boolean(card),
            detailsOpen: details ? details.open : true,
          };
        });
        assert.ok(focusedInfo.inCard, `expected focus inside newly added card for ${label}`);
        assert.ok(["INPUT", "SELECT", "TEXTAREA"].includes(focusedInfo.tag), `expected input focus for ${label}, got ${focusedInfo.tag}`);
        assert.equal(focusedInfo.detailsOpen, true, `expected details expanded for ${label}`);
      }
    }

    // 2. Test right-click canvas "新建任务" for all 5 polled/signal condition types.
    const canvas = page.locator(".graph-embedded");
    for (const label of RIGHT_CLICK_FIVE_TYPES) {
      const readyBox = await canvas.locator('[data-quest="ready"] svg').boundingBox();
      assert.ok(readyBox, "ready quest bounding box");
      const x = readyBox.x + readyBox.width / 2;
      const y = readyBox.y + readyBox.height + 70;
      const beforeIds = await canvas.locator("[data-quest]").evaluateAll(els => els.map(e => e.getAttribute("data-quest")));
      await page.mouse.click(x, y, { button: "right" });
      await page.getByRole("menuitem", { name: "新建任务" }).click();
      await page.getByRole("menuitem", { name: new RegExp(`^${label}$`) }).click();
      const dialog = TARGET_TYPES.includes(label)
        ? page.getByRole("dialog", { name: /选择资源/ })
        : page.getByRole("dialog", { name: label });
      await dialog.waitFor();
      await dialog.getByRole("button", { name: "确认" }).click();
      await dialog.waitFor({ state: "hidden" });
      await page.waitForFunction(
        n => document.querySelectorAll(".graph-embedded [data-quest]").length === n,
        beforeIds.length + 1,
      );
      // Newly created quest is selected and has 1 condition of that type.
      const cardTitle = await page.locator('[data-entry-key^="conditions/"] header strong').first().textContent();
      assert.equal(cardTitle?.trim(), label, `right-click new quest condition type for ${label}`);
      assert.equal(await page.locator('[data-entry-key^="conditions/"]').count(), 1);
      // Clean up created quest (wait for async pinyin auto-rename when ResourcePicker committed).
      if (TARGET_TYPES.includes(label)) {
        await page.waitForFunction(() => !document.querySelector('.graph-embedded [data-quest="quest_1"]'));
      }
      const liveIds = await canvas.locator("[data-quest]").evaluateAll(els => els.map(e => e.getAttribute("data-quest")));
      const liveCreatedId = liveIds.find(id => !beforeIds.includes(id));
      assert.ok(liveCreatedId, `expected live quest id for ${label}`);
      await canvas.locator(`[data-quest="${liveCreatedId}"] svg`).click({ button: "right" });
      await page.getByRole("menuitem", { name: "删除", exact: true }).click();
      await page.waitForFunction(
        n => document.querySelectorAll(".graph-embedded [data-quest]").length === n,
        beforeIds.length,
      );
    }
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
