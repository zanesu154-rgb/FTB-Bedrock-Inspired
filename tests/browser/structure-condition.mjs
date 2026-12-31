import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";
import { importUtilityCraft } from "./helpers/utilitycraft.mjs";
import { structureFile } from "../structure-fixture.mjs";

// Building a structure and starting a multiblock machine as conditions (docs/spec/structure-condition.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = (page, name) => process.env.BOARD_SHOTS ? page.screenshot({ path: `${process.env.BOARD_SHOTS}/build-${name}.png` }) : undefined;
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
    const openDetail = async () => { await press(node); await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail"))); };
    await openDetail();
    const add = page.locator('.detail-editor [data-detail-add="conditions"]');
    const choice = name => phone ? page.locator(".entry-type-options button").filter({ hasText: name }) : page.getByRole("menuitem", { name });
    const shut = () => page.keyboard.press("Escape");

    // Without UtilityCraft its two conditions are not offered.
    await press(add);
    await choice("搭建结构").waitFor();
    assert.equal(await choice("附近有指定方块").count(), 1);
    assert.equal(await choice("启动多方块机器").count() + await choice("附近机器的存量").count(), 0);
    await shot(page, phone ? "menu-phone" : "menu");
    await press(choice("搭建结构"));

    const dialog = page.locator("[data-build-dialog]");
    const confirm = page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true });
    await dialog.waitFor();
    assert.ok(await confirm.isDisabled());
    const load = (size, block) => dialog.locator("[data-structure-file]").setInputFiles({ name: "a.mcstructure", mimeType: "application/octet-stream", buffer: Buffer.from(structureFile(size, [[block]], () => 0)) });
    await load([3, 2, 2], "minecraft:stone_bricks");
    await dialog.getByText(/石砖块? ×12/).waitFor();
    await shot(page, phone ? "dialog-phone" : "dialog");
    await press(confirm);
    await dialog.waitFor({ state: "hidden" });

    // Its picture joins the details, and the card opens.
    const body = page.locator('.package-shell [data-ui-control="body"]').first(), picture = body.locator('[data-ui-control="structure_0"]');
    await picture.locator('[data-ui-control="materials"]').getByText("石砖 ×12").waitFor();
    const card = page.locator('[data-entry-key^="conditions/"]').last();
    await card.locator(".entry-summary").getByText("搭好图中的结构").waitFor();
    await card.getByText("3×2×2 · 12 个方块").waitFor();
    await shot(page, phone ? "card-phone" : "card");
    await press(card.locator("[data-build-picture]"));
    await card.locator(".entry-summary").getByText("搭好指定的结构").waitFor();
    await picture.waitFor({ state: "hidden" });
    await press(card.locator("[data-build-picture]"));
    await picture.waitFor();
    await press(card.locator("[data-build-open]"));
    await load([2, 2, 2], "minecraft:glass");
    await press(confirm);
    await picture.locator('[data-ui-control="materials"]').getByText("玻璃 ×8").waitFor();
    if (!phone) {
      await shut();
      await page.keyboard.press("Control+z");
      await picture.locator('[data-ui-control="materials"]').getByText("石砖 ×12").waitFor();
      // A press on the picture leads to the condition it belongs to.
      await press(page.locator("[data-detail-structure]"));
      await card.locator("[data-build-open]").waitFor();
    }

    if (!phone) {
      await page.reload();
      await node.waitFor();
      await importUtilityCraft(page);
      await openDetail();
      await press(add);
      await choice("附近机器的存量").waitFor();
      await press(choice("启动多方块机器"));
      await card.locator(".entry-summary").getByText("8 格内有已经启动的多方块机器").waitFor();
      await card.locator("label.field").filter({ hasText: /^目标/ }).locator("select").selectOption("block");
      await card.locator(".entry-summary").getByText("8 格内有已经启动的 Power Condenser Controller").waitFor();
      assert.equal(await card.getByText(/没有导入 UtilityCraft/).count(), 0);
      await shot(page, "machine");
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
