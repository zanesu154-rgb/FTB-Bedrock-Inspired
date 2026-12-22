import { checkIconCells } from "./helpers/icon-cell.mjs";
import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').click();
  const toolbar = page.locator(".entry-toolbar");
  const card = page.locator('[data-tour="last-reward"]:visible').last();
  const bundle = card.locator(".bundle-fields");
  const rows = bundle.locator("[data-bundle-row]");
  const icon = bundle.getByRole("textbox", { name: "图标", exact: true });
  async function add(label) {
    await toolbar.getByRole("button", { name: "添加奖励" }).click();
    const menu = page.getByRole("menu");
    assert.equal(await menu.getByRole("menuitem", { name: "物品组" }).count(), 0);
    await menu.getByRole("menuitem", { name: label, exact: true }).click();
    await card.locator("select:has(option[value=bundle])").first().selectOption("bundle");
    await bundle.waitFor();
    assert.equal(await rows.count(), 2);
    assert.equal(await icon.inputValue(), "");
  }
  async function item(index, id, count) {
    await rows.nth(index).locator(".resource-trigger").click();
    const dialog = page.getByRole("dialog", { name: /选择资源/ });
    await dialog.locator('[data-tour="resource-search"]').fill(id);
    await dialog.locator(`[data-tour="pick-${id}"]`).click();
    if (!index) await checkIconCells(page, dialog.locator(".resource-options .resource-art, .resource-selected .resource-art"));
    await dialog.locator('[data-tour="amount"]').fill(count);
    await dialog.locator('[data-tour="resource-confirm"]').click();
    await dialog.waitFor({ state: "hidden" });
  }
  // A scoreboard reward asks for its objective and points, and can have a display name.
  const count = await page.locator('[data-entry-key^="rewards/"]').count();
  await toolbar.getByRole("button", { name: "添加奖励" }).click();
  await page.getByRole("menuitem", { name: "记分板", exact: true }).click();
  const score = page.getByRole("dialog", { name: "记分板" });
  await score.locator('[name="objective"]').fill("coins");
  await score.locator('[name="amount"]').fill("0");
  await score.getByRole("button", { name: "确认" }).click();
  assert.ok(await score.isVisible());
  await score.locator('[name="amount"]').fill("5");
  await score.getByRole("button", { name: "确认" }).click();
  await card.getByText("coins +5").waitFor();
  const shown = card.getByRole("textbox", { name: "显示名称", exact: true });
  await shown.fill("金币");
  await shown.press("Enter");
  await card.getByText("金币 +5").waitFor();
  if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/score.png` });
  await shown.fill("");
  await shown.press("Enter");
  await card.getByText("coins +5").waitFor();
  await card.getByRole("button", { name: "删除" }).click();
  await page.waitForFunction(n => document.querySelectorAll('[data-entry-key^="rewards/"]').length === n, count);

  await add("自选奖励");
  await checkIconCells(page, bundle.locator(".resource-trigger .resource-art"));
  const name = bundle.getByRole("textbox", { name: "名称", exact: true });
  await name.fill("战士礼包");
  await name.press("Enter");
  await bundle.getByText("物品组：战士礼包（2 种物品）").waitFor();
  await item(0, "minecraft:diamond", "2-5");
  await item(1, "minecraft:apple", "3");
  assert.equal(await icon.inputValue(), "minecraft:diamond");
  const grip = index => rows.nth(index).locator(".bundle-grip");
  await grip(0).scrollIntoViewIfNeeded();
  await grip(1).dragTo(grip(0));
  assert.equal(await icon.inputValue(), "minecraft:apple");
  assert.equal(await rows.nth(1).getByLabel("数量", { exact: true }).inputValue(), "2-5");
  await bundle.locator('[data-tour="icon-picker"]').click();
  await checkIconCells(page, page.locator(".icon-grid img"));
  await page.getByRole("dialog").locator('button[title="minecraft:diamond"]').click();
  assert.equal(await icon.inputValue(), "minecraft:diamond");
  await bundle.getByRole("button", { name: "使用第一项物品" }).click();
  assert.equal(await icon.inputValue(), "minecraft:apple");
  const append = bundle.getByRole("button", { name: /添加物品/ });
  for (let i = 2; i < 8; i++) await append.click();
  assert.equal(await rows.count(), 8);
  assert.equal(await append.count(), 0);
  for (let i = 8; i > 2; i--) await rows.last().getByRole("button", { name: "删除" }).click();
  assert.ok(await rows.last().getByRole("button", { name: "删除" }).isDisabled());
  await page.locator('[data-tour="advanced"]:visible').click();
  await add("随机奖励");
  assert.equal(await name.inputValue(), "");
  const idField = i => rows.nth(i).getByLabel("物品 ID", { exact: true });
  const enter = async (i, id) => {
    await idField(i).fill(id);
    await idField(i).press("Enter");
  };
  await enter(0, "diamond");
  assert.equal(await idField(0).inputValue(), "minecraft:diamond");
  await enter(1, "other:");
  assert.equal(await idField(1).inputValue(), "other:");
  await enter(1, "other:gem");
  await append.click();
  assert.equal(await rows.count(), 3);
  // Wait for autosave. No transient empty selectors or incomplete IDs in
  // either the project or any of its undo/redo snapshots.
  await page.waitForFunction(async () => {
    const db = await new Promise(resolve => { indexedDB.open("tzgq").onsuccess = e => resolve(e.target.result); });
    const tx = db.transaction(["projects", "sessions"]);
    const read = name => new Promise(resolve => { tx.objectStore(name).getAll().onsuccess = e => resolve(e.target.result[0]); });
    const [project, session] = await Promise.all([read("projects"), read("sessions")]);
    db.close();
    const rewards = config => config.campaigns[0].quests.find(q => q.id === "ready").rewards;
    const bundle = rewards(project.config).at(-1)?.pool?.[0]?.reward;
    if (bundle?.type !== "bundle") return false;
    if (bundle.items.map(item => item.itemId).join() !== "minecraft:diamond,other:gem") throw Error("Invalid saved items");
    for (const { config } of session.history) {
      for (const reward of rewards(config)) {
        const leaves = reward.options ?? reward.pool?.map(row => row.reward) ?? [];
        for (const leaf of leaves) if (leaf.type === "bundle" && leaf.items.some(item => !/^[a-z0-9_]+:[a-z0-9_./]+$/.test(item.itemId))) {
          throw Error("Invalid item in undo history");
        }
      }
    }
    return true;
  });
  await page.reload();
  await page.locator('[data-quest="ready"] svg').waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
