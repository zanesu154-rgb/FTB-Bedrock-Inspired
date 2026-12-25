import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The "Related quests" section and quest links in descriptions (docs/spec/related-quests.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = (page, name) => process.env.BOARD_SHOTS ? page.screenshot({ path: `${process.env.BOARD_SHOTS}/related-${name}.png` }) : undefined;
try {
  for (const skin of ["adrift", "btb", "journal"]) for (const recipes of [false, true]) {
    if (skin === "btb" && recipes) continue;
    const name = skin + (recipes ? "-recipe" : "");
    const page = await (await browser.newContext({ locale: "zh-CN", viewport: { width: 1500, height: 980 } })).newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => { errors.push(error.message); console.error(error.stack?.slice(0, 500)); });
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator('[data-quest="ready"]').waitFor();
    const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+S")]);
    const backup = JSON.parse(await readFile(await download.path(), "utf8"));
    backup.skinId = skin;
    const trail = backup.config.campaigns[0];
    if (skin === "journal") for (const chapter of trail.chapters) for (const entry of chapter.pages) if (entry.width > 312) {
      trail.quests = trail.quests.filter(quest => quest.pageId !== entry.id);
      Object.assign(entry, { width: 312, height: 200, edges: [] });
    }
    const ids = trail.quests.filter(quest => quest.pageId === "route").map(quest => quest.id);
    const quest = id => trail.quests.find(entry => entry.id === id);
    const [first, veiled, last] = ids;
    for (const chapter of trail.chapters) delete chapter.requires;
    for (const entry of trail.chapters[0].pages) delete entry.edges;
    Object.assign(quest(first), { deps: [], related: { deps: true } });
    Object.assign(quest(veiled), { deps: [first], visibility: "hidden", reveal: { quests: [first], mode: "all" } });
    Object.assign(quest(last), { deps: [first, veiled], related: { deps: true, hidden: "hint" } });
    delete quest(last).visibility;
    delete quest(last).reveal;
    if (recipes) quest(last).recipes = [{ id: "torch", station: "crafting", inputs: [{ items: [{ itemId: "minecraft:coal" }] }, null, null, { items: [{ itemId: "minecraft:stick" }] }, null, null, null, null, null], output: { items: [{ itemId: "minecraft:torch" }], count: 4 } }];
    await page.keyboard.press("Control+O");
    await page.locator('dialog[open] input[type="file"]').setInputFiles({ name: "related.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
    await page.locator("dialog[open]").getByRole("button", { name: "导入", exact: true }).click();
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    await page.locator(`[data-quest="${last}"]`).waitFor();

    if (skin !== "journal" && !recipes) {
      // Switched on with nothing to list, the description keeps the whole width.
      await page.locator(`[data-quest="${first}"]`).click();
      await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
      const editor = page.locator(`[data-detail-editor="${first}"]`);
      await editor.waitFor();
      assert.equal(await editor.locator("[data-detail-related]").count(), 0);
      const field = await editor.getByRole("button", { name: "编辑说明", exact: true }).boundingBox();
      assert.ok(field.width > (await editor.boundingBox()).width * 0.9);
      await page.keyboard.press("Escape");
      await editor.waitFor({ state: "detached" });
    }

    // Editing: the section shows every prerequisite and opens its settings.
    await page.locator(`[data-quest="${last}"]`).click();
    await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
    await page.locator(`[data-detail-editor="${last}"]`).waitFor();
    await page.waitForTimeout(2500);
    await shot(page, name + "-edit");
    await page.locator('[data-detail-add="related"]').click();
    const form = page.locator(".detail-popover [data-related-form]");
    await form.locator("[data-related-add]").click();
    const search = page.getByRole("dialog", { name: "添加相关任务" }).or(page.locator("dialog[open]")).last();
    await search.locator("input").first().fill("nether");
    await page.keyboard.press("Enter");
    await form.locator('[data-related-row="nether"]').waitFor();
    await shot(page, name + "-form");
    await page.keyboard.press("Escape");

    // A link takes the place of the selected words, and the section lists its quest.
    await page.getByRole("button", { name: "编辑说明", exact: true }).click({ position: { x: 20, y: 6 } });
    const box = page.locator(".detail-inline-description");
    await box.fill("先去下界看看");
    await box.evaluate(element => element.setSelectionRange(2, 4));
    await page.locator(":is(.detail-editor, .journal-fields) [data-insert-link]").click();
    await page.locator("dialog[open] input").last().fill("ready");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(2500);
    await shot(page, name + "-link");
    assert.equal(await page.locator(".quest-sections textarea").first().inputValue(), "先去[下界](quest:ready)看看");

    // Player view: the hidden prerequisite says what to finish first, and a row opens its quest.
    await page.locator('[data-tour="player-toggle"]').click();
    if (skin === "journal") await page.locator(`[data-journal-quest="${last}"]`).first().click();
    else await page.locator(`[data-preview-quest="${last}"]`).first().click();
    await page.waitForTimeout(800);
    await shot(page, name + "-player");
    if (skin === "journal") {
      const rows = page.locator("[data-journal-related]");
      assert.match(await rows.textContent(), /前置任务.*\?\?\? 先完成：.*相关任务/);
      // The list follows, even when a bookmark shows one chapter only.
      const bookmark = page.locator('[data-journal-ribbon][aria-pressed="true"]');
      if (!await bookmark.count()) await page.locator("[data-journal-ribbon]").first().click();
      await rows.locator('[data-journal-related-quest="nether"]').click();
      await page.locator('[data-journal-detail="nether"]').waitFor();
      await page.locator('[data-journal-quest="nether"]').waitFor();
      assert.equal(await bookmark.getAttribute("data-journal-ribbon"), "beyond");
    } else {
      const row = index => page.locator(`[data-ui-control="related_${index}"]`);
      assert.match(await row(0).textContent(), /前置任务/);
      assert.match(await row(2).textContent(), /\?\?\?.*先完成：/);
      assert.match(await row(3).textContent(), /相关任务/);
      await row(4).locator('[data-ui-control="press"]').click();
      await page.locator('[data-ui-control^="tzgq_detail_"]').waitFor();
      await page.waitForTimeout(500);
      assert.doesNotMatch(await page.locator(".package-shell").textContent(), /先完成：/);
    }
    assert.deepEqual(errors, []);
    await page.context().close();
  }
} finally { await browser.close(); await server.close(); }
