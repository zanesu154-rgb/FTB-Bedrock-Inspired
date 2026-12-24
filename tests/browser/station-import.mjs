import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// Machine pages and pictures from an imported addon, guide lines, and zooming while cutting (docs/spec/custom-stations.md §4).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = (page, name) => process.env.BOARD_SHOTS ? page.screenshot({ path: `${process.env.BOARD_SHOTS}/import-${name}.png` }) : undefined;
const real = process.env.ADDON;

async function addon(page) {
  if (real) return readFileSync(real);
  const png = (width, height, color, box) => page.evaluate(([w, h, fill, [x, y, bw, bh]]) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const context = canvas.getContext("2d");
    context.fillStyle = fill;
    context.fillRect(x, y, bw, bh);
    return canvas.toDataURL("image/png").split(",")[1];
  }, [width, height, color, box ?? [0, 0, width, height]]);
  const at = (x, y) => ({ anchor_from: "top_left", anchor_to: "top_left", offset: [x, y] });
  const zip = new JSZip();
  zip.file("rp/manifest.json", JSON.stringify({ header: { name: "RP", uuid: "00000000-0000-4000-8000-000000000001", version: [1, 0, 0] }, modules: [{ type: "resources" }] }));
  zip.file("bp/manifest.json", JSON.stringify({ header: { name: "Mill", uuid: "00000000-0000-4000-8000-000000000002", version: [1, 0, 0] }, modules: [{ type: "data" }] }));
  zip.file("bp/blocks/crusher.json", JSON.stringify({ "minecraft:block": { description: { identifier: "mill:crusher" } } }));
  zip.file("rp/texts/zh_CN.lang", "tile.mill:crusher.name=粉碎机\n");
  zip.file("rp/texts/en_US.lang", "tile.mill:crusher.name=Crusher\n");
  zip.file("rp/ui/crusher.json", JSON.stringify({ namespace: "crusher", crusher_top: { type: "panel", size: [162, 72], controls: [
    { "energy@common.item_renderer": { size: [48, 48], ...at(20, 10) } },
    { "input@common.container_item": { size: [18, 18], ...at(76, 30) } }, { "progress@common.item_renderer": { size: [32, 32], ...at(95, 23) } },
    { "output@common.container_item": { size: [26, 26], ...at(128, 26) } },
  ] } }));
  zip.file("bp/blocks/electrolyzer.json", JSON.stringify({ "minecraft:block": { description: { identifier: "mill:electrolyzer" } } }));
  zip.file("rp/ui/electrolyzer.json", JSON.stringify({ namespace: "electrolyzer", electrolyzer_top: { type: "panel", size: [162, 72], controls: [
    { "liquid_input@common.item_renderer": { size: [48, 48], ...at(20, 10) } }, { "progress@common.item_renderer": { size: [32, 32], ...at(70, 20) } },
    { "liquid_output@common.item_renderer": { size: [48, 48], ...at(100, 10) } },
  ] } }));
  for (let i = 0; i <= 8; i++) zip.file(`rp/textures/ui/water/f_0${i}.png`, await png(48, 48, "#33c", [16, 48 - i * 6, 16, i * 6]), { base64: true });
  for (let i = 0; i <= 8; i++) zip.file(`rp/textures/ui/hydrogen_gas/f_0${i}.png`, await png(48, 48, "#9cf", [16, 48 - i * 6, 16, i * 6]), { base64: true });
  for (let i = 0; i <= 6; i++) zip.file(`rp/textures/ui/energy/f_0${i}.png`, await png(48, 48, "#0cc", [16, 48 - i * 8, 16, i * 8]), { base64: true });
  zip.file("rp/textures/ui/big.png", await png(80, 20, "#c0c"), { base64: true });
  return zip.generateAsync({ type: "nodebuffer" });
}

try {
  for (const phone of [false, true]) {
    const context = await browser.newContext(phone ? { locale: "zh-CN", viewport: { width: 344, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { locale: "zh-CN", viewport: { width: 1500, height: 980 } });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const press = locator => phone ? locator.tap() : locator.click();
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const node = page.locator('[data-quest="ready"] svg').first();
    await node.waitFor();
    await page.locator('[data-tour="main-file"] input').first().setInputFiles({ name: "mill.mcaddon", mimeType: "application/zip", buffer: await addon(page) });
    await page.locator(".pack-name-row").first().waitFor({ state: "attached", timeout: 90000 });
    await press(node);
    if (phone) {
      const details = page.getByRole("button", { name: "章节详情", exact: true });
      if (await details.count() && await details.getAttribute("aria-pressed") !== "true") await press(details);
      const panel = page.locator(".inspector-quest").locator("details").filter({ has: page.locator(".recipe-list") });
      await press(panel.locator("summary"));
      await press(panel.locator("[data-recipe-new]"));
    } else {
      await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
      await press(page.locator('.detail-editor [data-detail-add="recipes"]'));
    }
    const recipes = page.locator("[data-recipe-dialog]");
    const station = page.locator("[data-station-dialog]");
    const items = role => station.locator(`[data-station-item="${role}"]`);
    await press(recipes.locator("[data-station-new]"));
    await press(station.locator("[data-station-import]"));
    const source = page.locator('[data-station-source="crusher.crusher_top"]');
    await source.waitFor();
    await page.waitForTimeout(300);
    await shot(page, phone ? "list-phone" : "list");
    await press(source);
    await station.locator("[data-station-notice]").waitFor();
    assert.equal(await station.locator("[data-station-name]").inputValue(), "粉碎机");
    assert.deepEqual([await items("input").count(), await items("output").count()], [1, 1]);
    assert.doesNotMatch(await station.innerText(), /ui\.|validation\./);

    // The bar can show another state, in the same place.
    // In a real pack the bar lies under a border of the same size, which is out of reach.
    const bar = items("part").nth(real ? 1 : 0);
    const before = await bar.boundingBox();
    await press(bar);
    await press(station.locator("[data-station-replace]"));
    const pictures = page.locator("[data-pack-pictures]");
    await pictures.locator("[data-picture-search]").fill("energy");
    await press(pictures.locator('[data-pack-picture="energy"]'));
    const states = page.locator("[data-picture-states]");
    await states.locator("[data-picture-state]").fill("2");
    await shot(page, phone ? "states-phone" : "states");
    await press(page.getByRole("button", { name: "使用这部分", exact: true }));
    await states.waitFor({ state: "hidden" });
    const after = await bar.boundingBox();
    assert.ok(Math.abs(after.x - before.x) < 1 && Math.abs(after.height - before.height) < 1, JSON.stringify([before, after]));

    // Turning swaps the sides, four times bring it back.
    const rotate = station.locator("[data-station-rotate]");
    await press(rotate);
    const turned = await bar.boundingBox();
    assert.ok(Math.abs(turned.width - before.height) < 1 && Math.abs(turned.height - before.width) < 1);
    for (let i = 0; i < 3; i++) await press(rotate);
    assert.ok(Math.abs((await bar.boundingBox()).width - before.width) < 1);

    // A slot pushed against another one shows a line along the shared edge.
    await press(station.locator('[data-station-add="slot"]'));
    const field = name => station.locator(`[data-station-field="${name}"]`);
    const other = items("input").first();
    await press(other);
    const [x, y] = [Number(await field("x").inputValue()), Number(await field("y").inputValue())];
    await press(items("input").nth(1));
    await field("y").fill(String(y + 18));
    await field("x").fill(String(x));
    assert.equal(await station.locator('[data-station-guide="y"]').count(), 1);
    assert.equal(await station.locator('[data-station-guide="x"]').count(), 2);
    await shot(page, phone ? "guides-phone" : "guides");
    await field("x").fill(String(x + 3));
    assert.equal(await station.locator('[data-station-guide="x"]').count(), 0);
    await station.locator('[data-station-guide="y"]').waitFor({ state: "detached" });
    await press(station.locator("[data-station-remove]"));

    // Zooming in keeps the cut in view, and dragging then works in finer steps.
    await press(station.locator('[data-station-add="image"]'));
    const crop = page.locator("[data-station-crop]");
    const picture = await page.evaluate(() => Object.assign(document.createElement("canvas"), { width: 1200, height: 600 }).toDataURL("image/png").split(",")[1]);
    await crop.locator("input[type=file]").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
    const size = name => crop.locator(`[data-crop-field="${name}"]`);
    await size("width").fill("200");
    await size("height").fill("100");
    await size("x").fill("600");
    await size("y").fill("300");
    await press(crop.locator('[data-crop-zoom="in"]'));
    await press(crop.locator('[data-crop-zoom="in"]'));
    assert.equal(await crop.locator("[data-crop-scale]").innerText(), "256%");
    const view = await crop.locator(".station-crop-frame").boundingBox(), cut = await crop.locator(".station-crop-box").boundingBox();
    assert.ok(cut.x > view.x && cut.x + cut.width < view.x + view.width && cut.y > view.y && cut.y + cut.height < view.y + view.height, JSON.stringify([view, cut]));
    await page.mouse.move(cut.x + cut.width, cut.y + cut.height);
    await page.mouse.down();
    await page.mouse.move(cut.x + cut.width + 20, cut.y + cut.height, { steps: 3 });
    await page.mouse.up();
    const perPixel = cut.width / 200;
    assert.ok(Math.abs(Number(await size("width").inputValue()) - 200 - 20 / perPixel) <= 2, await size("width").inputValue());
    if (phone) {
      // Two fingers zoom without moving the cut.
      const client = await context.newCDPSession(page);
      const width = await size("width").inputValue();
      const middle = [view.x + view.width / 2, view.y + view.height / 2];
      const touch = (type, spread) => client.send("Input.dispatchTouchEvent", { type, touchPoints: spread ? [-spread, spread].map((dx, id) => ({ x: middle[0] + dx, y: middle[1], id })) : [] });
      await touch("touchStart", 30);
      for (const spread of [40, 50, 60]) await touch("touchMove", spread);
      await touch("touchEnd");
      assert.ok(parseInt(await crop.locator("[data-crop-scale]").innerText()) > 400, await crop.locator("[data-crop-scale]").innerText());
      assert.equal(await size("width").inputValue(), width);
    }
    await shot(page, phone ? "crop-phone" : "crop");
    await page.getByRole("dialog").last().getByRole("button", { name: "取消", exact: true }).click();
    await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
    await station.waitFor({ state: "hidden" });
    assert.equal(await recipes.locator('[data-recipe-slot="0"]').count(), 1);
    await page.waitForTimeout(300);
    await shot(page, phone ? "recipe-phone" : "recipe");

    // A machine that only moves liquids: tanks are filled like slots, and nothing sticks out of the board.
    await press(recipes.locator("[data-station-new]"));
    await press(station.locator("[data-station-import]"));
    await press(page.locator('[data-station-source="electrolyzer.electrolyzer_top"]'));
    await station.locator("[data-station-notice]").waitFor();
    const outer = await station.locator(".station-frame").boundingBox(), inner = await station.locator(".station-board").boundingBox();
    assert.ok(inner.x >= outer.x && inner.x + inner.width <= outer.x + outer.width, JSON.stringify([outer, inner]));
    await shot(page, phone ? "tanks-phone" : "tanks");
    await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
    await station.waitFor({ state: "hidden" });
    const tanks = recipes.locator("[data-recipe-tank]");
    const fluid = page.locator("[data-fluid-dialog]");
    const count = await tanks.count();
    assert.equal(count, real ? 4 : 2);
    await press(tanks.first());
    await press(fluid.locator('[data-fluid="water"]').first());
    assert.equal(await fluid.locator("[data-fluid-name]").inputValue(), "水");
    await fluid.locator("[data-fluid-amount]").fill("1000");
    await shot(page, phone ? "fluid-phone" : "fluid");
    await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
    await press(tanks.last());
    await press(fluid.locator('[data-fluid="hydrogen_gas"]'));
    await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
    await fluid.waitFor({ state: "hidden" });
    assert.equal(await recipes.locator(".recipe-materials").innerText(), "水 1000 mB");
    assert.match(await tanks.last().getAttribute("aria-label"), /hydrogen gas/);
    const place = await recipes.locator(".recipe-board").boundingBox(), drawn = await recipes.locator(".recipe-board .recipe-picture").boundingBox();
    assert.ok(drawn.x >= place.x && drawn.x + drawn.width <= place.x + place.width, JSON.stringify([place, drawn]));
    await shot(page, phone ? "poured-phone" : "poured");
    await press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
    await recipes.waitFor({ state: "hidden" });
    if (phone) await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
    await page.locator('.package-shell [data-ui-control="recipe_0"]').first().waitFor();
    await page.waitForTimeout(400);
    await shot(page, phone ? "poured-detail-phone" : "poured-detail");
    if (!phone) {
      // Stations can also be made and changed from the file menu, without a recipe.
      await page.keyboard.press("Escape");
      await page.getByText("文件", { exact: true }).click();
      await page.locator(".file-menu-items [data-station-manager-open]").click();
      const manager = page.locator("[data-station-manager]");
      await manager.waitFor();
      const before = await manager.locator("[data-station-manage]").count();
      await page.waitForTimeout(300);
      await shot(page, "manager");
      await manager.locator("[data-station-manage-import]").click();
      await page.locator('[data-station-source="crusher.crusher_top"]').click();
      await station.locator("[data-station-notice]").waitFor();
      await page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }).click();
      await station.waitFor({ state: "hidden" });
      assert.equal(await manager.locator("[data-station-manage]").count(), before + 1);
      await manager.locator("[data-station-manage]").last().click();
      await station.locator("[data-station-delete]").click();
      await station.waitFor({ state: "hidden" });
      assert.equal(await manager.locator("[data-station-manage]").count(), before);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
