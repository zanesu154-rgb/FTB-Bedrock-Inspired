import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// Quests shown on several pages (docs/spec/linked-quests.md): creating, editing, player view, deleting.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = (page, name) => process.env.BOARD_SHOTS ? page.screenshot({ path: `${process.env.BOARD_SHOTS}/link-${name}.png` }) : undefined;
try {
  for (const skin of ["adrift", "btb", "journal"]) {
    const page = await (await browser.newContext({ locale: "zh-CN", viewport: { width: 1500, height: 980 } })).newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator('[data-quest="ready"]').waitFor();
    if (skin !== "adrift") {
      const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+S")]);
      const backup = JSON.parse(await readFile(await download.path(), "utf8"));
      backup.skinId = skin;
      if (skin === "journal") for (const chapter of backup.config.campaigns[0].chapters) for (const entry of chapter.pages) if (entry.width > 312) {
        // The journal's sheet is narrower than the wide comparison page.
        backup.config.campaigns[0].quests = backup.config.campaigns[0].quests.filter(quest => quest.pageId !== entry.id);
        Object.assign(entry, { width: 312, height: 200, edges: [] });
      }
      await page.keyboard.press("Control+O");
      await page.locator('dialog[open] input[type="file"]').setInputFiles({ name: "links.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
      await page.locator("dialog[open]").getByRole("button", { name: "导入", exact: true }).click();
      await page.locator("dialog[open]").waitFor({ state: "hidden" });
      await page.locator('[data-quest="ready"]').waitFor();
    }
    const node = id => page.locator(`[data-quest="${id}"]`);
    const item = name => page.getByRole("menuitem", { name, exact: true });
    // From the quest's menu: pages that already show it are greyed out, and the editor goes to the new link.
    await node("ready").click({ button: "right" });
    await item("添加链接到… ›").or(page.getByRole("menuitem", { name: /添加链接到/ })).first().click();
    const places = await page.locator('[role="menuitem"]').evaluateAll(list => list.map(entry => [entry.textContent, entry.disabled]));
    assert.ok(places.some(([, disabled]) => disabled));
    await page.getByRole("menuitem", { name: /穿过传送门/ }).first().click();
    await node("ready").waitFor();
    await node("nether").waitFor();
    assert.equal(await page.locator("[data-link-mark]").count(), 1);
    const inspector = page.locator("[data-quest-link]");
    if (!await inspector.count()) await page.getByRole("button", { name: "属性", exact: true }).or(page.getByRole("tab", { name: "属性", exact: true })).first().click();
    await inspector.waitFor();
    assert.match(await inspector.textContent(), /主世界的准备/);
    await page.waitForTimeout(1500);
    await shot(page, skin + "-edit");

    // Dragging moves the link alone.
    const box = await node("ready").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    const moved = await node("ready").boundingBox();
    assert.ok(moved.x > box.x + 10, "link moved");

    // The player view opens the details here instead of going to the quest's own page.
    await page.locator('[data-tour="player-toggle"]').click();
    if (skin === "journal") {
      await page.locator('[data-journal-quest="ready"]').first().waitFor();
      assert.equal(await page.locator('[data-journal-quest="ready"]').count(), 2);
      await page.locator('[data-journal-quest="ready"]').last().click();
      await page.waitForTimeout(400);
      await page.locator(".tree-entry.active").filter({ hasText: "expedition" }).waitFor();
    } else {
      const button = page.locator('[data-preview-quest="ready"]').first();
      await button.waitFor();
      await page.waitForTimeout(800);
      await button.click();
      await page.locator('[data-ui-control^="tzgq_detail_"]').first().waitFor();
      await page.locator(".tree-entry.active").filter({ hasText: "expedition" }).waitFor();
    }
    await shot(page, skin + "-player");
    await page.locator('[data-tour="player-toggle"]').locator("xpath=preceding-sibling::*[1]").click();

    // Deleting the link leaves the quest.
    await page.locator(".tree-entry").filter({ hasText: "expedition" }).click();
    await node("ready").click();
    await page.keyboard.press("Delete");
    await node("ready").waitFor({ state: "detached" });
    await page.locator(".tree-entry").filter({ hasText: "route" }).click();
    await node("ready").waitFor();
    assert.equal(await page.locator("[data-link-mark]").count(), 0);
    // From an empty spot: pick a quest by name.
    await page.locator(".tree-entry").filter({ hasText: "expedition" }).click();
    await node("ready").waitFor({ state: "detached" });
    const boundary = await page.locator(".quest-page-boundary").boundingBox();
    await page.mouse.click(boundary.x + boundary.width - 12, boundary.y + boundary.height - 12, { button: "right" });
    await item("链接任务…").click();
    await page.locator(".modal-root[open] input").fill("ready");
    await page.locator(".quest-search-results button").first().click();
    await node("ready").waitFor();
    assert.deepEqual(errors, []);
    await page.context().close();
  }
} finally { await browser.close(); await server.close(); }
