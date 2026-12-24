import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// Recipes shown in quest details: editing, preview and undo (docs/spec/recipe-display.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = (page, name) => process.env.BOARD_SHOTS ? page.screenshot({ path: `${process.env.BOARD_SHOTS}/recipe-${name}.png` }) : undefined;
try {
  for (const phone of [false, true]) {
    const context = await browser.newContext(phone ? { locale: "zh-CN", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { locale: "zh-CN", viewport: { width: 1500, height: 980 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const press = locator => phone ? locator.tap() : locator.click();
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const node = page.locator('[data-quest="ready"] svg').first();
    await node.waitFor();
    await press(node);
    const picker = page.getByRole("dialog", { name: /选择资源/ });
    const choose = async (id, count) => {
      await picker.getByLabel("搜索中文名、英文名或 ID").fill(id);
      await press(picker.locator(`[data-tour="pick-minecraft:${id}"]`));
      if (count) await picker.getByLabel("数量", { exact: true }).fill(String(count));
      await press(picker.getByRole("button", { name: "确认", exact: true }));
      await picker.waitFor({ state: "hidden" });
    };
    const dialog = page.locator("[data-recipe-dialog]");
    const slot = name => dialog.locator(`[data-recipe-slot="${name}"]`);
    const panel = page.locator(".inspector-quest").locator("details").filter({ has: page.locator(".recipe-list") });
    if (phone) {
      const details = page.getByRole("button", { name: "章节详情", exact: true });
      if (await details.count() && await details.getAttribute("aria-pressed") !== "true") await press(details);
      await press(panel.locator("summary"));
      await press(panel.locator("[data-recipe-new]"));
    } else {
      await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
      await press(page.locator('.detail-editor [data-detail-add="recipes"]'));
    }
    await dialog.waitFor();

    // One pick fills the next empty slots until it is stopped.
    await press(slot(0));
    await choose("iron_ingot");
    for (const i of [1, 2, 3, 5, 6, 7, 8]) await press(slot(i));
    await press(dialog.getByRole("button", { name: "完成", exact: true }));
    await press(slot(4));
    await choose("coal");
    await press(slot("output"));
    await choose("iron_block", 4);
    assert.equal(await dialog.locator(".recipe-materials").textContent(), "铁锭 ×8、煤炭 ×1");
    // Every station keeps its own items, so trying another one takes nothing along and loses nothing.
    await press(dialog.locator('[data-station="furnace"]'));
    assert.doesNotMatch(await slot(0).getAttribute("aria-label"), /铁锭/);
    assert.doesNotMatch(await slot("output").getAttribute("aria-label"), /铁块/);
    await press(dialog.locator('[data-station="crafting"]'));
    assert.match(await slot(0).getAttribute("aria-label"), /铁锭/);
    assert.match(await slot("output").getAttribute("aria-label"), /铁块/);
    await press(slot("output"));
    await dialog.locator("[data-recipe-text]").fill("用铁匠铺的铁锭");
    assert.equal(await dialog.locator(".recipe-materials").textContent(), "用铁匠铺的铁锭");
    await dialog.locator("[data-recipe-text]").fill("");
    assert.equal(await dialog.locator(".recipe-materials").textContent(), "铁锭 ×8、煤炭 ×1");
    await dialog.locator("[data-recipe-name]").fill("特制铁块");
    await dialog.getByRole("checkbox", { name: "无序合成" }).check();
    await page.waitForTimeout(100);
    const box = await dialog.locator(".recipe-picture").boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    await shot(page, phone ? "dialog-phone" : "dialog");
    await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
    await dialog.waitFor({ state: "hidden" });
    assert.match(await panel.locator(".recipe-row").textContent(), /特制铁块/);

    if (phone) await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
    const body = page.locator('.package-shell [data-ui-control="body"]').first();
    await body.locator('[data-ui-control="recipe_0"]').waitFor();
    assert.equal(await body.locator('[data-ui-control="station"]').innerText(), "工作台（无序）：特制铁块");
    assert.equal(await body.locator('[data-ui-control="materials"]').innerText(), "铁锭 ×8、煤炭 ×1");
    assert.equal(await body.locator('[data-ui-control="item_output_count"]').innerText(), "4");
    // Station and items are one picture, so they cannot drift apart.
    assert.ok(await body.locator('[data-ui-control="recipe_0"] canvas').evaluate(canvas => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      return data.some(Boolean);
    }));
    assert.equal(await body.locator('[data-ui-control="recipe_0"] [data-ui-control^="item_"]:not([data-ui-control$="_count"])').count(), 0);
    // Description on the left, recipe on the right.
    const description = await body.locator('[data-ui-control="description"]').boundingBox();
    const recipe = await body.locator('[data-ui-control="recipe_0"]').boundingBox();
    assert.ok(description.x + description.width <= recipe.x, JSON.stringify([description, recipe]));
    await page.waitForTimeout(400);
    await shot(page, phone ? "detail-phone" : "detail");
    // The button for another recipe covers neither the text nor the buttons below.
    const plus = await page.locator('[data-detail-add="recipes"]').boundingBox();
    const scroll = await body.locator('[data-ui-control="description_scroll"]').boundingBox(), back = await body.locator('[data-ui-control="back"]').boundingBox();
    assert.ok(plus.y >= scroll.y + scroll.height - 1 && plus.y + plus.height <= back.y + 1, JSON.stringify([plus, scroll, back]));

    // Pressing the recipe opens it again; clearing it and confirming removes it.
    await press(page.locator("[data-detail-recipe]"));
    await dialog.waitFor();
    assert.match(await slot("output").getAttribute("aria-label"), /特制铁块/);
    await press(dialog.locator("[data-recipe-delete]"));
    await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
    await body.locator('[data-ui-control="recipe_0"]').waitFor({ state: "hidden" });
    if (phone) {
      // Recipes of the game fill themselves in, with the potion's own name.
      await press(panel.locator("[data-recipe-new]"));
      await press(dialog.locator("[data-recipe-list]"));
      const list = page.getByRole("dialog", { name: "从原版或附属包选择" });
      await list.locator("[data-recipe-source]").first().waitFor();
      await shot(page, "list-phone");
      await list.locator("[data-recipe-search]").fill("迅捷药水");
      await press(list.locator('[data-recipe-source="minecraft:potion@swiftness"]'));
      await list.waitFor({ state: "hidden" });
      assert.equal(await dialog.locator('[data-station="brewing"]').getAttribute("aria-pressed"), "true");
      assert.match(await slot(1).getAttribute("aria-label"), /粗制药水/);
      await shot(page, "brewing-phone");
      // Each potion has a picture of its own.
      const bottles = [slot(1), slot("output")].map(button => button.locator("img").getAttribute("src"));
      const [from, to] = await Promise.all(bottles);
      assert.ok(from && to && from !== to);
      // The kind of potion can be changed by hand.
      await press(slot("output"));
      await dialog.locator("[data-recipe-potion]").selectOption("strong_swiftness");
      assert.match(await slot("output").getAttribute("aria-label"), /迅捷药水 II$/);
      await dialog.locator("[data-recipe-potion]").selectOption("swiftness");
      await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
      await body.locator('[data-ui-control="recipe_0"]').waitFor();
      assert.match(await body.locator('[data-ui-control="station"]').innerText(), /^酿造台：迅捷药水/);
      assert.match(await body.locator('[data-ui-control="materials"]').innerText(), /^糖 ×1、粗制药水 ×1、烈焰粉 ×1$/);

      // Several ways to make one thing are one row in the list, and take turns in one recipe.
      await press(panel.locator("[data-recipe-new]"));
      await press(dialog.locator("[data-recipe-list]"));
      await list.locator("[data-recipe-search]").fill("铁粒");
      await list.locator("[data-recipe-source]").first().waitFor();
      assert.equal(await list.locator("[data-recipe-source]").count(), 1);
      assert.doesNotMatch(await list.innerText(), /validation\.|ui\./);
      await list.locator("[data-recipe-search]").fill("钻石");
      await list.getByText(/工作台、熔炉|熔炉、工作台/).first().waitFor();
      assert.doesNotMatch(await list.innerText(), /validation\.|ui\./);
      await list.locator("[data-recipe-search]").fill("铁粒");
      await press(list.locator("[data-recipe-source]"));
      const choices = page.locator("[data-recipe-ways]");
      await shot(page, "ways-phone");
      await press(choices.locator("[data-recipe-select-all]").first());
      const picked = await choices.locator("input:checked").count();
      assert.ok(picked > 5, String(picked));
      // Ways of another station cannot share the picture, so choosing one starts over.
      await press(choices.locator("input:not(:checked)").first());
      assert.equal(await choices.locator("input:checked").count(), 1);
      await press(choices.locator("[data-recipe-select-all]").first());
      await press(page.getByRole("dialog").last().getByRole("button", { name: /^确认/ }));
      await choices.waitFor({ state: "hidden" });
      assert.equal(await dialog.locator("[data-recipe-way]").count(), picked);
      await press(dialog.locator("[data-recipe-way]").nth(2));
      await press(dialog.locator("[data-recipe-remove-way]"));
      assert.equal(await dialog.locator("[data-recipe-way]").count(), picked - 1);
      await shot(page, "way-edit-phone");
      await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
      await body.locator('[data-ui-control="recipe_1"]').waitFor();
      assert.match(await body.locator('[data-ui-control="recipe_1"] [data-ui-control="materials"]').innerText(), /等 ×1、煤炭 ×1$/);
      await shot(page, "two-phone");
    } else {
      await page.keyboard.press("Control+z");
      await body.locator('[data-ui-control="recipe_0"]').waitFor();
      assert.equal(await body.locator('[data-ui-control="station"]').innerText(), "工作台（无序）：特制铁块");
      // The journal shows it under the description.
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "外观", exact: true }).click();
      await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
      await page.locator(".graph-embedded [data-journal-node]").first().waitFor();
      await page.locator('.graph-embedded [data-quest="ready"]').dblclick();
      const row = page.locator('[data-journal-recipe="0"]');
      await row.waitFor();
      await row.getByText("铁锭 ×8").waitFor();
      await page.waitForTimeout(400);
      await shot(page, "journal");
      await row.locator("[data-detail-recipe]").click();
      await dialog.waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
