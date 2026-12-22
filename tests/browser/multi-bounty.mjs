import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// Several bounty boards (docs/spec/multi-bounty.md §4): one entry each on the left, one row each in the series dialog.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const skin of ["journal", "btb"]) {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator('.graph-embedded [data-quest="ready"]').waitFor();
    const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/${skin}-${name}.png` }); };
    const button = name => page.getByRole("button", { name, exact: true });
    const save = async () => {
      const download = page.waitForEvent("download");
      await page.keyboard.press("Control+S");
      return JSON.parse(await readFile(await (await download).path(), "utf8")).config;
    };
    await button("外观").click();
    await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption(skin);

    const tree = page.locator("#tree-panel");
    const boards = tree.locator("[data-board]");
    const side = page.locator(".bounty-editor");
    await tree.locator('[data-tour="bounty"]').click();
    await button("启用悬赏榜").click();
    assert.equal(await boards.count(), 1);
    await tree.locator("[data-board-add]").click();
    assert.equal(await boards.count(), 2);
    assert.equal(await boards.nth(1).getAttribute("aria-current"), "true");
    // A new board has a reputation scoreboard of its own.
    const objective = side.getByLabel("声望记分板", { exact: true });
    assert.equal(await objective.inputValue(), "tzgq_rep_2");

    const rename = async (index, name) => {
      await boards.nth(index).click({ button: "right" });
      await page.getByRole("menuitem", { name: "重命名", exact: true }).click();
      await page.locator(".tree-rename").fill(name);
      await page.locator(".tree-rename").press("Enter");
      await boards.nth(index).filter({ hasText: name }).waitFor();
    };
    await rename(0, "主世界");
    await rename(1, "下界");

    // Bounties can move to a pool on the other board; the editor follows.
    const bounties = tree.locator("[data-bounty]");
    await tree.locator(".bounty-tree").getByRole("button", { name: "+ 悬赏", exact: true }).first().click();
    assert.equal(await bounties.count(), 2);
    const pools = side.locator("label.field").filter({ hasText: "悬赏池" }).locator("select").last();
    const target = await pools.locator('optgroup[label="主世界"] option').first().getAttribute("value");
    await pools.selectOption(target);
    assert.equal(await boards.nth(0).getAttribute("aria-current"), "true");
    assert.equal(await bounties.count(), 2);
    await shot("edit");
    let config = await save();
    assert.equal(config.bounty, undefined);
    assert.deepEqual(config.bounties.map(board => board.pools[0].bounties.length), [2, 1]);
    assert.notEqual(config.bounties[0].id, config.bounties[1].id);

    // Reordering keeps the open board.
    await boards.nth(0).click({ button: "right" });
    await page.getByRole("menuitem", { name: "下移", exact: true }).click();
    assert.match(await boards.nth(1).innerText(), /主世界/);
    assert.equal(await boards.nth(1).getAttribute("aria-current"), "true");
    await button("撤销").first().click();
    assert.match(await boards.nth(0).innerText(), /主世界/);

    // Player view: each board has its own page and simulation, which survives switching.
    await button("玩家视角").click();
    const shell = page.locator(".package-shell");
    const series = shell.locator('[data-ui-control^="tzgq_modal_"]');
    const open = async name => {
      if (skin === "journal") await shell.locator('[data-ui-control="title_slot"] button').click();
      else await shell.getByRole("button", { name: "切换系列", exact: true }).click();
      const row = series.getByRole("button", { name, exact: true });
      await row.waitFor();
      await shot("series");
      await row.click();
      await shell.getByText(name, { exact: true }).first().waitFor();
    };
    const accepted = () => skin === "journal" ? shell.locator('[data-ui-control="claimable"], [data-ui-control="active"]').count()
      : shell.locator('[data-ui-control="accepted"]').count();
    await shell.getByText("主世界", { exact: true }).first().waitFor();
    if (skin === "btb") {
      await shell.getByRole("button", { name: "新悬赏", exact: true }).first().click();
      await shell.getByRole("button", { name: "接取", exact: true }).click();
      await shell.locator('[data-ui-control^="tzgq_bounty_detail_"] button[data-ui-control="back"], [data-ui-control^="tzgq_bounty_detail_"] [data-ui-control="back"] button').first().click();
      await shell.locator('[data-ui-control="accepted"]').waitFor();
      await open("下界");
      assert.equal(await accepted(), 0);
      await shot("second");
      await open("主世界");
      assert.equal(await accepted(), 1);
    } else {
      await open("下界");
      await shot("second");
      await open("主世界");
    }

    // Deleting asks first, then opens a remaining board.
    await button("编辑").first().click();
    page.once("dialog", dialog => { assert.match(dialog.message(), /1 条悬赏/); void dialog.accept(); });
    await boards.nth(1).click({ button: "right" });
    await page.getByRole("menuitem", { name: "删除", exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll("[data-board]").length === 1);
    config = await save();
    assert.deepEqual(config.bounties.length, 1);

    // Eight at most.
    for (let i = 0; i < 7; i++) await tree.locator("[data-board-add]").click();
    assert.equal(await boards.count(), 8);
    assert.ok(await tree.locator("[data-board-add]").isDisabled());
    config = await save();
    assert.equal(new Set(config.bounties.map(board => board.reputation?.objective ?? "tzgq_rep")).size, 8);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`${skin} boards passed`);
  }
} finally {
  await browser.close();
  await server.close();
}
