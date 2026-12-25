import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// A new quest's ID follows its title and first goal. Whatever is open for the quest has to stay open.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const problems = [];
try {
  for (const skin of ["adrift", "btb", "journal"]) for (const phone of [false, true]) {
    const name = skin + (phone ? " phone" : "");
    const context = await browser.newContext({ locale: "zh-CN", viewport: phone ? { width: 390, height: 844 } : { width: 1500, height: 980 }, hasTouch: phone, isMobile: phone });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", error => problems.push(name + ": " + error.message));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator('[data-quest="ready"]').first().waitFor();
    if (skin !== "adrift") {
      const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+S")]);
      const backup = JSON.parse(await readFile(await download.path(), "utf8"));
      backup.skinId = skin;
      if (skin === "journal") for (const chapter of backup.config.campaigns[0].chapters) for (const entry of chapter.pages) if (entry.width > 312) {
        backup.config.campaigns[0].quests = backup.config.campaigns[0].quests.filter(quest => quest.pageId !== entry.id);
        Object.assign(entry, { width: 312, height: 200, edges: [] });
      }
      await page.keyboard.press("Control+O");
      await page.locator('dialog[open] input[type="file"]').setInputFiles({ name: "rename.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
      await page.locator("dialog[open]").getByRole("button", { name: "导入", exact: true }).click();
      await page.locator("dialog[open]").waitFor({ state: "hidden" });
    }
    await page.locator('[data-quest="ready"]').first().waitFor();
    const click = locator => phone ? locator.dispatchEvent("click") : locator.click();
    await (phone ? page.locator(`[data-quest="ready"]`).first().tap() : page.locator(`[data-quest="ready"]`).first().click());
    await click(page.getByRole("button", { name: /\+\s*后继/ }).first());
    await page.waitForTimeout(600);
    await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
    const editor = page.locator("[data-detail-editor]");
    await editor.waitFor({ state: "attached" });
    await page.waitForTimeout(2500);
    const id = () => editor.getAttribute("data-detail-editor");
    // Marks the element, so a detail that closed and opened again is noticed too.
    await editor.evaluate(element => { element.dataset.same = "yes"; });
    const check = async (step, from) => {
      try {
        await page.waitForFunction(from => { const now = document.querySelector("[data-detail-editor]")?.dataset.detailEditor; return now && now !== from; }, from, { timeout: 6000 });
        await page.waitForTimeout(2500);
        assert.equal(await editor.getAttribute("data-same"), "yes", "reopened");
      } catch (error) { problems.push(`${name}, ${step}: ${await editor.count() ? String(error.message).split("\n")[0] : "detail closed"}`); return false; }
      return true;
    };

    // Goal: the card of the goal being edited stays open as well.
    const start = await id();
    await click(page.locator('[data-detail-entry^="conditions/"]').first());
    await click(page.getByRole("dialog", { name: "编辑条件" }).getByRole("button", { name: "更换", exact: true }));
    await click(page.getByRole("menuitem", { name: /收集/ }).or(page.locator("dialog[open] button").filter({ hasText: "检查玩家背包" })).first());
    const picker = page.getByRole("dialog", { name: /选择资源/ });
    await page.waitForTimeout(800);
    if (!await picker.count()) await click(page.getByRole("dialog", { name: "编辑条件" }).locator(".resource-trigger").first());
    await picker.getByRole("textbox").fill("minecraft:oak_log");
    await picker.getByRole("textbox").press("Enter");
    const save = picker.getByRole("button", { name: "确认", exact: true });
    if (await save.isVisible()) await click(save);
    await picker.waitFor({ state: "hidden" });
    await page.waitForTimeout(2500);
    if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/rename-${name}-goal.png` });
    if (!await check("goal", start)) { await context.close(); continue; }
    if (!await page.getByRole("dialog", { name: "编辑条件" }).count()) problems.push(`${name}, goal: card closed`);
    else {
      const from = await id();
      await click(page.getByRole("dialog", { name: "编辑条件" }).locator(".resource-trigger").first());
      await picker.getByRole("textbox").fill("minecraft:diamond");
      await picker.getByRole("textbox").press("Enter");
      if (await save.isVisible()) await click(save);
      await picker.waitFor({ state: "hidden" });
      if (!await check("other goal", from)) { await context.close(); continue; }
      if (!await page.getByRole("dialog", { name: "编辑条件" }).count()) problems.push(`${name}, other goal: card closed`);
    }
    await page.keyboard.press("Escape");

    // Title.
    const before = await id();
    await click(page.getByRole("button", { name: "编辑标题" }).first());
    const title = page.locator(".detail-inline").first();
    await title.fill("去找僵尸");
    await title.press("Enter");
    const kept = await check("title", before);
    if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/rename-${name}-title.png` });
    if (kept) {
      const renamed = await id();
      await page.keyboard.press("Control+z");
      const undone = await check("undo", renamed);
      if (undone && !phone) {
        // The properties panel saves while typing; the field keeps the cursor.
        const from = await id();
        const field = page.locator(".quest-sections").getByLabel("标题", { exact: true }).or(page.locator(".quest-sections textarea").first()).first();
        await field.click();
        await field.fill("守夜人");
        if (await check("panel", from) && !await field.evaluate(element => element === document.activeElement)) problems.push(name + ", panel: focus lost");
      }
    }
    await context.close();
  }
} finally { await browser.close(); await server.close(); }
assert.deepEqual(problems, []);
