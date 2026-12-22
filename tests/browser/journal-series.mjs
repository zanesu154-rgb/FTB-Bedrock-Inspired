import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const mode of ["single", "board", "two"]) {
    const page = await browser.newPage({ locale: "zh-CN", deviceScaleFactor: process.env.BOARD_SHOTS ? 3 : 1, viewport: { width: 1440, height: 900 } });
    if (mode === "board") await page.clock.install();
    if (mode === "board") await page.addInitScript(() => {
      // Make the initial timed offer and the refreshed row deterministic.
      Math.random = () => 0.01;
    });
    page.setDefaultTimeout(12000);
    await skipStartupDialogs(page);
    await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const button = name => page.getByRole("button", { name, exact: true });
    await page.locator('.graph-embedded [data-quest="ready"]').waitFor();
    const download = page.waitForEvent("download");
    await page.keyboard.press("Control+S");
    const backup = JSON.parse(await readFile(await (await download).path(), "utf8"));
    if (mode === "two") backup.config.campaigns[1].progressMode = "solo";
    else backup.config.campaigns.splice(1);
    if (mode === "board") {
      backup.config.bounty = {         titleKey: "tzgq.bounty.board", slots: 3, icon: "book", refreshMinutes: 1,
        reroll: { cost: { type: "xp", amount: 0, unit: "points" } },
        reputation: { unlocks: [{ at: 2, slots: 1 }] },
        pools: [{           id: "pool", weight: 1, bounties: ["common", "rare", "epic", "legend"].map((rarity, i) => {
          const titleKey = "tzgq.bounty.hunt_" + i;
          const descriptionKey = titleKey + ".desc";
          backup.lang.zh_CN[titleKey] = ["林间巡查", "遗迹守卫", "补给委托", "幸运宝藏"][i];
          backup.lang.zh_CN[descriptionKey] = "前往指定地点，勾选下方条件后交付悬赏。";
          backup.lang.en_US[titleKey] = ["Forest patrol", "Guard the ruins", "Supplies", "Lucky treasure"][i];
          backup.lang.en_US[descriptionKey] = "Visit the site and check the box below.";
          const options = ["apple", "diamond"].map(id => ({ type: "item", itemId: "minecraft:" + id, count: 1 }));
          return {              id: "hunt_" + i, titleKey, descriptionKey, icon: "book", weight: 1, rarity,
            ...(i === 0 ? { timeLimitMinutes: 1 } : i === 1 ? { noDeath: true } : {}),
            conditions: [{ id: "check", type: "checkmark" }],
            rewards: [{ id: "reward", ...(i === 2 ? { type: "choice", options } : i === 3 ?
              { type: "random", pool: options.map(reward => ({ weight: 1, reward })) } : options[0])              }]            };
        })         }]       };
      backup.lang.zh_CN["tzgq.bounty.board"] = "悬赏榜";
      backup.lang.en_US["tzgq.bounty.board"] = "Bounties";

    }
    await page.keyboard.press("Control+O");
    await page.locator('dialog[open] input[type="file"]').setInputFiles({
      name: "journal.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
    });
    await button("导入").click();
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    await button("外观").click();
    await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
    await button("玩家视角").click();
    const book = page.locator(".journal-book");
    const title = book.locator("[data-journal-series]");
    await book.locator('[data-journal-quest="ready"]').waitFor();
    if (mode === "single") {
      assert.equal(await title.count(), 0);
      await book.locator(".journal-list > strong").waitFor();
    } else {
      const all = await title.innerText();
      const questBook = await book.boundingBox();
      const questFont = await book.evaluate(el => getComputedStyle(el).fontFamily);
      // The scope title starts at the left edge of its button.
      const inset = await title.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().left - el.getBoundingClientRect().left;
      });
      assert.ok(Math.abs(inset) < 3, "title inset " + inset);
      await book.locator("[data-journal-ribbon]").first().click();
      assert.notEqual(await title.innerText(), all);
      await title.click();
      const dialog = page.locator("[data-journal-series-dialog]");
      await dialog.getByRole("button", { name: "返回" }).click();
      assert.notEqual(await title.innerText(), all);
      await title.click();
      const row = dialog.locator('[data-ui-control="modal_button_1"]');
      if (mode === "board") assert.match(await row.innerText(), /悬赏榜/);
      await row.getByRole("button").click();
      if (mode === "board") {
        const board = page.locator('[data-ui-control="tzgq_journal_board"]');
        const ui = name => board.locator(`[data-ui-control="${name}"]`);
        const press = name => ui(name).getByRole("button").first().click();
        const shot = async name => {
          if (process.env.BOARD_SHOTS) {
            const r = await board.boundingBox();
            const scale = r.width / 320;
            await page.screenshot({              path: process.env.BOARD_SHOTS + "/" + name + ".png",
              clip: { x: r.x - 20 * scale, y: r.y - 14 * scale, width: 344 * scale, height: 226 * scale }            });
          }
        };
        await ui("reroll").waitFor();
        await shot("info");
        // Same place and same text size as the quest book.
        const boardBox = await board.boundingBox();
        for (const key of ["x", "y", "width", "height"]) assert.ok(Math.abs(boardBox[key] - questBook[key]) < 1, key);
        assert.equal(await board.evaluate(el => getComputedStyle(el).fontFamily), questFont);
        // The corner shows its idle art; the title tint stays translucent so the name remains readable.
        const corner = ui("close").locator('[data-texture="textures/tzgq/journal/journal_corner_back_default"]');
        assert.equal(await corner.isVisible(), true);
        await ui("title_slot").getByRole("button").hover();
        const tint = ui("title_slot").locator('[data-texture="textures/tzgq/journal/journal_highlight"]').first();
        assert.equal(await tint.evaluate(el => getComputedStyle(el).opacity), "0.3");
        await page.mouse.down();
        await shot("title");
        await page.mouse.move(0, 0);
        await page.mouse.up();
        assert.equal(await ui("common").count(), 0);
        await ui("bookmark_0").getByRole("button").first().click();
        await page.mouse.move(0, 0);
        await shot("ribbons-player");
        const onBoard = await board.evaluate(el => {
          const box = el.getBoundingClientRect(), unit = box.width / 320;
          const at = (x, y) => document.elementFromPoint(box.left + x * unit, box.top + y * unit)?.closest("[data-ui-control^=bookmark_]")?.dataset.uiControl;
          // The exported cover ignores the pointer, so compare a closed bookmark's layer with the cover's.
          const layer = name => Number(getComputedStyle(el.querySelector(`[data-ui-control="${name}"]`)).zIndex);
          return [at(-5, 32), at(2, 32), at(-5, 48), layer("frame") > Number(getComputedStyle(el.querySelector('[data-ui-control="bookmark_1"] [data-ui-control="normal"]')).zIndex)];
        });
        assert.deepEqual(onBoard, ["bookmark_0", "bookmark_0", "bookmark_1", true]);
        assert.match(await ui("common").innerText(), /普通/);
        await shot("rarity");
        await ui("bookmark_0").getByRole("button").first().click();
        assert.equal(await ui("common").count(), 0);
        await press("offer_3");
        await ui("requirement").waitFor();
        await shot("locked");
        await press("offer_0");
        await ui("lock").waitFor();
        await shot("offered");
        await press("lock");
        await ui("unlock").waitFor();
        await press("info");
        await press("reroll");
        await press("offer_0");
        await ui("unlock").waitFor();
        await press("accept");
        await ui("abandon").waitFor();
        await shot("active");
        await press("action");
        await ui("claim").waitFor();
        await shot("ready");
        await press("claim");
        await ui("reroll").waitFor();
        assert.equal(await ui("journal_done").innerText().then(t => t.includes("1")), true);
        await press("offer_0");
        await ui("refresh").waitFor();
        await shot("waiting");
        // Refresh now fills only this slot and opens its new bounty.
        await press("reroll");
        await ui("lock").waitFor();
        await press("accept");
        await page.clock.fastForward(61000);
        await ui("cancel_failed").waitFor();
        await shot("failed");
        await ui("close").click();

        await book.locator('[data-journal-quest="ready"]').waitFor();

        // Edit view: quests and bounties are both edited in the book, and switching never lands on the flowchart.
        await button("编辑").click();
        await page.locator(".journal-canvas-close").click();
        await book.locator("[data-detail-editor]").waitFor();
        const shotBook = async name => {
          if (process.env.BOARD_SHOTS) await book.screenshot({ path: process.env.BOARD_SHOTS + "/" + name + ".png" });
        };
        await shotBook("edit-quest");
        await title.click();
        await dialog.locator('[data-ui-control="modal_button_1"]').getByRole("button").click();
        const hunt = book.locator('[data-detail-editor="hunt_0"]');
        const data = id => book.locator(`[data-journal-data="${id}"]`);
        const field = page.locator("[data-field-popover]");
        const tree = page.locator(".bounty-tree");
        const side = page.locator(".bounty-editor");
        // The board's own page opens first. Every row edits the same data as the properties panel.
        await book.locator("[data-journal-board]").waitFor();
        assert.equal(await book.locator('[data-journal-info][aria-pressed="true"]').count(), 1);
        assert.equal(await tree.locator('[aria-current="true"]').innerText(), "榜单信息");
        assert.notEqual(await tree.locator(".tree-children > div").nth(1).evaluate(el => getComputedStyle(el, "::after").borderTopStyle), "none");
        await button("属性").click();
        // A board name that does not fit stays on one line.
        await data("name").getByRole("button").click();
        await field.locator("input").fill("Adventurer Bounties of the North");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Escape");
        await title.filter({ hasText: "Adventurer" }).waitFor();
        assert.ok(await title.evaluate(el => el.scrollHeight <= el.clientHeight && el.firstElementChild.scrollWidth > el.firstElementChild.clientWidth));
        await shotBook("long-board-name");
        await data("name").getByRole("button").click();
        await field.locator("input").fill("悬赏榜");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Escape");
        await title.filter({ hasText: "悬赏榜" }).waitFor();
        await data("slots").getByRole("button").click();
        await field.locator("input").fill("4");
        await shotBook("board-info");
        if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/board-info-page.png" });
        await page.keyboard.press("Escape");
        await field.waitFor({ state: "hidden" });
        assert.equal(await book.locator("[data-journal-board]").count(), 1);
        assert.equal(await data("slots").locator("b").innerText(), "4");
        assert.equal(await side.getByLabel("初始槽位").inputValue(), "4");
        await data("reroll").getByRole("button").first().click();
        await field.locator("select").first().selectOption("item");
        await page.keyboard.press("Escape");
        assert.equal(await data("reroll").locator("b").innerText(), "1x");
        // The item's icon opens the picker straight away.
        await data("reroll").locator(".journal-data-pick").click();
        await page.getByRole("dialog", { name: "选择资源 · 物品" }).getByRole("button", { name: "取消", exact: true }).click();
        await data("unlock").getByRole("button").click();
        assert.ok((await field.locator("optgroup option").allInnerTexts()).includes("准备出发"));
        await page.keyboard.press("Escape");
        const thresholds = await book.locator('[data-journal-data^="threshold."]').count();
        await book.locator("[data-journal-threshold]").click();
        await book.locator(`[data-journal-data="threshold.${thresholds}"]`).waitFor();

        await book.locator('[data-journal-quest="hunt_0"]').click();
        await hunt.waitFor();
        assert.equal(await tree.locator('[aria-current="true"]').getAttribute("data-bounty"), "hunt_0");
        await side.locator('[data-bounty-offer="hunt_0"]').waitFor();
        await data("weight").getByRole("button").click();
        await field.locator("input").fill("7");
        await page.keyboard.press("Escape");
        assert.equal(await side.getByLabel("权重", { exact: true }).inputValue(), "7");
        await data("noDeath").getByRole("button").click();
        assert.equal(await data("noDeath").getByRole("button").getAttribute("aria-pressed"), "true");
        await data("noDeath").getByRole("button").click();
        await data("requires").getByRole("button").click();
        await field.locator("select").selectOption({ label: "准备出发" });
        await page.keyboard.press("Escape");
        assert.equal(await data("requires").locator("b").innerText(), "准备出发");
        await shotBook("bounty-settings");
        // Every rarity can take a new bounty, also one without any. Bookmarks still list used rarities only.
        assert.equal(await book.locator("[data-journal-add]").count(), 5);
        assert.equal(await book.locator("[data-journal-ribbon]").count(), 4);
        await book.locator('[data-journal-add="uncommon"]').click();
        await book.locator("[data-detail-editor]:not([data-detail-editor^=hunt_])").waitFor();
        assert.equal(await data("rarity").locator("b").innerText(), "优秀");
        assert.equal(await book.locator("[data-journal-ribbon]").count(), 5);
        await tree.getByRole("button", { name: "+ 新建悬赏池" }).click();
        assert.equal(await tree.locator("[data-bounty-pool]").count(), 2);
        const tab = id => book.locator(`[data-journal-tab="${id}"]`);
        await book.locator('[data-journal-board="pool"]').waitFor();
        await tab("bounties").click();
        await book.locator('[data-journal-add="uncommon"]').click();
        const pools = page.getByRole("dialog", { name: "选择悬赏池" });
        await pools.locator("[data-pool]").nth(1).click();
        assert.equal(await data("pool").locator("b").innerText(), "悬赏池 2");
        // The book's second tab lists pools. A pool's page has its bounties, then its own settings.
        await tab("pools").click();
        await book.locator('[data-journal-board="pool"]').waitFor();
        assert.equal(await book.locator('[data-journal-pool=""]').count(), 2);
        assert.equal(await book.locator('[data-journal-pool=""][aria-pressed="true"]').innerText(), "悬赏池 2");
        assert.equal(await tree.locator('[aria-current="true"]').getAttribute("data-bounty-pool"), await data("id").locator("b").innerText());
        await side.getByLabel("池权重").waitFor();
        await data("name").getByRole("button").click();
        await field.locator("input").fill("雪原委托");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Escape");
        await data("id").getByRole("button").click();
        await field.locator("input").fill("pool");
        await page.keyboard.press("Tab");
        await field.getByText("ID 已被其他悬赏池使用。").waitFor();
        await field.locator("input").fill("snow");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Escape");
        assert.equal(await data("name").locator("b").innerText(), "雪原委托");
        assert.equal(await data("id").locator("b").innerText(), "snow");
        assert.match(await tree.locator('[data-bounty-pool="snow"]').innerText(), /雪原委托/);
        await shotBook("pool-page");
        await tab("bounties").click();
        await data("pool").waitFor();
        assert.equal(await data("pool").locator("b").innerText(), "雪原委托");
        await tab("pools").click();
        await book.locator("[data-journal-pool-bounty]").last().click();
        assert.equal(await tab("bounties").getAttribute("aria-pressed"), "true");
        await data("pool").waitFor();
        await tree.locator('[data-bounty-pool="snow"]').click();
        await book.locator('[data-journal-board="pool"]').waitFor();
        if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/bounty-pool.png" });
        await side.getByRole("button", { name: "删除池" }).click();
        await book.locator("[data-journal-board]").waitFor();
        await tree.locator("[data-bounty]").last().click();
        await book.locator("[data-journal-remove]").click();
        await book.locator("[data-journal-board]").waitFor();
        await tree.locator('[data-bounty="hunt_0"]').click();
        await hunt.waitFor();
        assert.equal(await title.innerText(), "悬赏榜");
        assert.equal(await book.locator("[data-journal-tab]").count(), 2);
        assert.equal(await book.locator("[data-journal-quest]").count(), 4);
        await shotBook("edit-bounty");
        await hunt.locator(".journal-heading-title button").click();
        await hunt.locator("input.detail-inline").fill("新的巡查");
        await page.keyboard.press("Enter");
        await book.locator('[data-journal-quest="hunt_0"]').filter({ hasText: "新的巡查" }).waitFor();
        await hunt.locator('[data-detail-add="rewards"]').click();
        await page.locator(".editor-context-menu").getByText("经验", { exact: true }).click();
        await page.locator("dialog[open]").locator("button.primary").click();
        await hunt.locator('[data-detail-entry^="rewards/"]').nth(1).waitFor();
        await page.keyboard.press("Escape");
        // A title that fills the whole column is not cut, and the sidebar has no sign controls in this style.
        await hunt.locator(".journal-heading-title button").click();
        await hunt.locator("input.detail-inline").fill("【限时】冰火双晶调配");
        await page.keyboard.press("Enter");
        const long = book.locator('[data-journal-quest="hunt_0"] .journal-name');
        await long.filter({ hasText: "冰火双晶" }).waitFor();
        assert.deepEqual(await long.locator("span:not(span span)").allInnerTexts(), ["【限时】冰火双晶", "调配"]);
        const cut = await long.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el.firstElementChild);
          const text = range.getBoundingClientRect(), row = el.closest("button").getBoundingClientRect();
          const unit = row.width / el.closest("button").offsetWidth;
          return [Math.round(row.width / unit), Math.round((text.right - row.left) / unit), el.scrollWidth - el.clientWidth];
        });
        assert.deepEqual(cut, [98, 91, 0]);
        await shotBook("long-title");
        await side.locator(".bounty-back").click();
        assert.equal(await side.locator(".bounty-sign").count(), 0);
        await side.locator(".bounty-rows button").first().scrollIntoViewIfNeeded();
        if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/bounty-side.png" });
        await side.locator(".bounty-rows button").first().click();
        const offer = side.locator("[data-bounty-offer]");
        assert.equal(await offer.locator(".bounty-sign").count(), 0);
        assert.equal(await offer.getByText("告示牌材质").count(), 0);
        if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/bounty-offer.png" });
        await side.locator(".bounty-back").click();
        await side.locator(".resource-trigger").click();
        const picker = page.locator("dialog[open]");
        await picker.locator("input").first().fill("minecraft:diamond");
        if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/bounty-cost.png" });
        await page.keyboard.press("Escape");
        await book.locator('[data-journal-ribbon="rare"]').click();
        assert.equal(await title.innerText(), "稀有");
        // Closed bookmarks sit behind the cover, the open one above it, in both views.
        const inBook = await book.evaluate(el => {
          const box = el.getBoundingClientRect(), unit = box.width / 320;
          const at = (x, y) => document.elementFromPoint(box.left + x * unit, box.top + y * unit)?.closest(".journal-ribbon")?.dataset.journalRibbon;
          return [at(-5, 32), at(2, 32), at(-5, 48), at(2, 48)];
        });
        assert.deepEqual(inBook, ["common", undefined, "rare", "rare"]);
        await shotBook("ribbons-edit");
        await book.locator('[data-journal-quest="hunt_1"]').click();
        await book.locator('[data-detail-editor="hunt_1"]').waitFor();
        await title.click();
        await dialog.locator('[data-ui-control="modal_button_0"]').getByRole("button").click();
        await book.locator('[data-journal-quest="ready"]').waitFor();
        await book.locator("[data-detail-editor]").waitFor();
        assert.equal(await page.locator("[data-journal-flow-shell]").count(), 0);
        await button("玩家视角").click();
        await book.locator('[data-journal-quest="ready"]').waitFor();
      } else {
        await book.locator(`[data-journal-quest="${backup.config.campaigns[1].quests[0].id}"]`).waitFor();
      }
      assert.equal(await title.innerText(), all);
    }
    console.log(mode, "journal series passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
