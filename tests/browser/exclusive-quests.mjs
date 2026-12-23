import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// "Choose only one" quests (docs/spec/exclusive-quests.md §4): the menu entry, the property panel and the simulation.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const skin of ["btb", "journal", "adrift"]) {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator('.graph-embedded [data-quest="ready"]').waitFor();
    const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/route-${skin}-${name}.png` }); };
    const button = name => page.getByRole("button", { name, exact: true });
    const save = async () => {
      const download = page.waitForEvent("download");
      await page.keyboard.press("Control+S");
      return JSON.parse(await readFile(await (await download).path(), "utf8")).config;
    };
    await button("外观").click();
    await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption(skin);

    const quests = (await save()).campaigns[0].quests;
    const last = quests.filter(quest => quest.chapterId === quests[0].chapterId && quest.pageId === quests[0].pageId).at(-1).id;
    const node = id => page.locator(`.graph-embedded [data-quest="${id}"]`);
    await node(last).click({ button: "right" });
    await page.getByRole("menuitem", { name: "添加二选一分支", exact: true }).click();
    const added = (await save()).campaigns[0].quests.slice(quests.length);
    assert.equal(added.length, 2);
    await shot("canvas");
    assert.equal(added[0].exclusiveGroup, added[1].exclusiveGroup);
    assert.deepEqual(added.map(quest => quest.deps), [[last], [last]]);
    await shot("canvas");
    assert.equal(await page.locator(".graph-embedded [data-exclusive-mark]").count(), 2);
    // The new quest is selected, so its competitor is marked.
    assert.equal(await node(added[0].id).getAttribute("data-dependency-highlight"), "true");

    await page.getByRole("tab", { name: "属性", exact: true }).or(button("属性")).first().click();
    const panel = page.locator(".exclusive-group");
    const section = page.locator("details", { has: panel }).last();
    if (!await section.evaluate(element => element.open)) await section.locator("summary").first().click();
    await panel.scrollIntoViewIfNeeded();
    assert.equal(await panel.locator(".dependency-tag").count(), 1);
    await shot("edit");
    // Leaving a pair dissolves it; adding the quest back restores the choice.
    await panel.locator(".dependency-tag").getByRole("button").last().click();
    assert.equal(await page.locator(".graph-embedded [data-exclusive-mark]").count(), 0);
    await panel.locator("input").fill(added[0].id);
    await panel.locator(".dependency-options button").first().click();
    assert.equal(await panel.locator(".dependency-tag").count(), 1);
    assert.equal(new Set((await save()).campaigns[0].quests.slice(-2).map(quest => quest.exclusiveGroup)).size, 1);
    // Player view: finishing one route shuts the other, and its detail says so.
    await button("玩家视角").click();
    const sheet = page.locator(".package-preview");
    if (skin !== "journal") {
      const slot = id => page.locator(`[data-preview-quest="${id}"]`).first();
      await slot(added[0].id).waitFor();
      await slot(added[1].id).click();
      await sheet.getByText("只能选一个：").first().waitFor();
      await shot("pick");
      await sheet.locator('[data-ui-control="back"] button, [data-ui-control="close"] button').last().click();
      await slot(added[0].id).click({ button: "right" });
      await page.getByRole("menuitem", { name: "已完成", exact: true }).click();
      await slot(added[1].id).click();
      await sheet.getByText("已选择其他路线").first().waitFor();
      await shot("closed");
    } else {
      const note = page.locator("[data-journal-route]");
      await note.waitFor();
      assert.match(await note.textContent(), /^只能选一个：/);
      await shot("pick");
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
