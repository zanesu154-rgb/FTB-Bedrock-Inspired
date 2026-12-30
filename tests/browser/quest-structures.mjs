import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";
import { structureFile } from "../structure-fixture.mjs";

// Block pictures in quest details: building, import, preview and undo (docs/spec/quest-structures.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = (page, name) => process.env.BOARD_SHOTS ? page.screenshot({ path: `${process.env.BOARD_SHOTS}/structure-${name}.png` }) : undefined;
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
    await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
    const add = page.locator('.detail-editor [data-detail-add="structures"]');
    await press(add);
    const dialog = page.locator("[data-structure-dialog]");
    const confirm = () => press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
    await dialog.waitFor();

    // The first press asks for a block, which then goes wherever it is pressed.
    const cell = i => dialog.locator(`[data-structure-cell="${i}"]`);
    await press(cell(0));
    const picker = page.getByRole("dialog", { name: /选择资源/ });
    await picker.getByLabel("搜索中文名、英文名或 ID").fill("stone_bricks");
    await press(picker.locator('[data-tour="pick-minecraft:stone_bricks"]'));
    await confirm();
    await picker.waitFor({ state: "hidden" });
    for (const i of [0, 1, 2]) if (!/·/.test(await cell(i).getAttribute("aria-label"))) await press(cell(i));
    await dialog.locator('[data-structure-text="titleKey"]').fill("三块石砖");
    assert.match(await dialog.locator("[data-structure-preview]").innerText(), /石砖块? ×3/);
    await shot(page, phone ? "dialog-phone" : "dialog");
    const box = await dialog.locator("[data-structure-preview] canvas").boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    await confirm();
    await dialog.waitFor({ state: "hidden" });

    const body = page.locator('.package-shell [data-ui-control="body"]').first();
    const picture = body.locator('[data-ui-control="structure_0"]');
    await picture.waitFor();
    assert.equal(await picture.locator('[data-ui-control="station"]').innerText(), "三块石砖");
    assert.equal(await picture.locator('[data-ui-control="materials"]').innerText(), "石砖 ×3");
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.package-shell [data-ui-control="structure_art"] canvas');
      return canvas && canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data.some(Boolean);
    });
    const description = await body.locator('[data-ui-control="description"]').boundingBox(), art = await picture.boundingBox();
    assert.ok(description.x + description.width <= art.x, JSON.stringify([description, art]));
    await shot(page, phone ? "detail-phone" : "detail");

    // Pressing the picture opens it again. A file takes the place of its blocks and keeps the title.
    await press(page.locator("[data-detail-structure]"));
    await dialog.waitFor();
    // Leaving the file window without a file must not close this one.
    await dialog.locator("[data-structure-file]").evaluate(input => input.dispatchEvent(new Event("cancel", { bubbles: true })));
    assert.ok(await dialog.isVisible());
    await dialog.locator("[data-structure-file]").setInputFiles({ name: "hut.mcstructure", mimeType: "application/octet-stream", buffer: Buffer.from(structureFile([2, 2, 2], [["minecraft:glass"]], () => 0)) });
    await dialog.locator('[data-structure-block="minecraft:glass"]').waitFor();
    // Three more fill the quest: then neither pictures nor recipes can be added.
    for (let i = 0; i < 3; i++) {
      await press(dialog.locator("[data-structure-new]"));
      await dialog.locator("[data-structure-file]").setInputFiles({ name: "hut.mcstructure", mimeType: "application/octet-stream", buffer: Buffer.from(structureFile([2, 2, 2], [["minecraft:glass"]], () => 0)) });
      await dialog.locator('[data-structure-block="minecraft:glass"]').waitFor();
    }
    assert.equal(await dialog.locator("[data-structure-new]").count(), 0);
    await confirm();
    await dialog.waitFor({ state: "hidden" });
    await body.locator('[data-ui-control="structure_3"]').waitFor();
    assert.equal(await picture.locator('[data-ui-control="station"]').innerText(), "三块石砖");
    assert.equal(await picture.locator('[data-ui-control="materials"]').innerText(), "玻璃 ×8");
    assert.ok(await add.isDisabled() && await page.locator('.detail-editor [data-detail-add="recipes"]').isDisabled());

    if (!phone) {
      await page.keyboard.press("Control+z");
      await body.locator('[data-ui-control="structure_3"]').waitFor({ state: "hidden" });
      assert.equal(await picture.locator('[data-ui-control="materials"]').innerText(), "石砖 ×3");
      // The journal shows it under the description.
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "外观", exact: true }).click();
      await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
      await page.locator(".graph-embedded [data-journal-node]").first().waitFor();
      await page.locator('.graph-embedded [data-quest="ready"]').dblclick();
      const row = page.locator('[data-journal-structure="0"]');
      await row.getByText("石砖 ×3").waitFor();
      await page.waitForTimeout(400);
      await shot(page, "journal");
      await row.locator("[data-detail-structure]").click();
      await dialog.waitFor();
      await press(dialog.locator("[data-structure-delete]"));
      await confirm();
      await row.waitFor({ state: "hidden" });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
