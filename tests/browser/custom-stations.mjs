import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// Machine pages of the author's own: building, uploading, using, changing and undoing them (docs/spec/custom-stations.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shot = (page, name) => process.env.BOARD_SHOTS ? page.screenshot({ path: `${process.env.BOARD_SHOTS}/station-${name}.png` }) : undefined;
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
    const confirm = () => press(page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }));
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
    const recipes = page.locator("[data-recipe-dialog]");
    const station = page.locator("[data-station-dialog]");
    const items = role => station.locator(`[data-station-item="${role}"]`);
    const field = name => station.locator(`[data-station-field="${name}"]`);
    const move = async (x, y) => { await field("x").fill(String(x)); await field("y").fill(String(y)); };
    await press(recipes.locator("[data-station-new]"));
    await station.waitFor();

    await confirm();
    await station.getByRole("alert").waitFor();
    await station.locator("[data-station-name]").fill("粉碎机");
    await press(station.locator('[data-station-add="slot"]'));
    await move(40, 50);
    await station.locator("[data-station-required]").check();
    await press(station.locator('[data-station-add="arrow"]'));
    await move(62, 50);
    await press(station.locator("[data-station-rotate]"));
    await press(station.locator('[data-station-add="large"]'));
    assert.equal(await station.locator('[data-station-role="output"]').getAttribute("aria-pressed"), "true");
    await move(105, 40);
    await press(station.locator('[data-station-add="slot"]'));
    await press(station.locator('[data-station-role="output"]'));
    await move(105, 70);
    await press(station.locator('[data-station-add="energy"]'));
    await move(8, 30);
    assert.deepEqual([await items("input").count(), await items("output").count(), await items("part").count()], [1, 2, 2]);

    // Dragging lands on whole units, and nothing leaves the board.
    const input = items("input").first();
    const before = await input.boundingBox();
    const board = await station.locator(".station-board").boundingBox();
    const unit = board.width / 155;
    await page.mouse.move(before.x + 8, before.y + 8);
    await page.mouse.down();
    await page.mouse.move(before.x + 8 + unit * 3.4, before.y + 8 - unit * 5.2, { steps: 4 });
    await page.mouse.up();
    assert.deepEqual([await field("x").inputValue(), await field("y").inputValue()], ["43", "45"]);
    await field("x").fill("-50");
    assert.equal(await field("x").inputValue(), "1");
    await move(40, 50);
    if (!phone) {
      await input.focus();
      await page.keyboard.press("ArrowRight");
      assert.equal(await field("x").inputValue(), "41");
      await page.keyboard.press("ArrowLeft");
    }
    await page.waitForTimeout(200);
    await shot(page, phone ? "phone" : "desktop");
    assert.doesNotMatch(await station.innerText(), /ui\.|validation\./);

    // A picture goes under everything, no wider than the page.
    await press(station.locator('[data-station-add="image"]'));
    const crop = page.locator("[data-station-crop]");
    const picture = await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 800, height: 400 });
      const context = canvas.getContext("2d");
      context.fillStyle = "#c33"; context.fillRect(0, 0, 400, 400);
      context.fillStyle = "#36c"; context.fillRect(400, 0, 400, 400);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await crop.locator("input[type=file]").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
    await crop.locator("[data-crop-size]").waitFor();
    assert.match(await crop.locator("[data-crop-size]").innerText(), /155×78/);
    const view = await crop.locator(".station-crop").boundingBox();
    await page.mouse.move(view.x + view.width * 0.5, view.y + view.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(view.x + view.width * 0.75, view.y + view.height * 0.75, { steps: 4 });
    await page.mouse.up();
    await crop.locator("[data-crop-width]").fill("60");
    assert.match(await crop.locator("[data-crop-size]").innerText(), /60×60/);
    await shot(page, phone ? "crop-phone" : "crop");
    await press(page.getByRole("button", { name: "使用这部分", exact: true }));
    await crop.waitFor({ state: "hidden" });
    assert.equal(await items("part").count(), 3);
    assert.equal(await field("width").inputValue(), "60");
    const pixel = () => station.locator("canvas").evaluate(canvas => [...canvas.getContext("2d").getImageData(77 * 4, 32 * 4, 1, 1).data]);
    await page.waitForFunction(() => document.querySelector("[data-station-dialog] canvas")?.getContext("2d").getImageData(77 * 4, 32 * 4, 1, 1).data[3]);
    assert.deepEqual(await pixel(), [51, 102, 204, 255]);
    await confirm();
    await station.waitFor({ state: "hidden" });

    // The recipe uses it at once.
    const slot = name => recipes.locator(`[data-recipe-slot="${name}"]`);
    await press(slot(0));
    await choose("iron_ore");
    if (await recipes.getByRole("button", { name: "完成", exact: true }).count()) await press(recipes.getByRole("button", { name: "完成", exact: true }));
    await press(slot("output"));
    await choose("raw_iron", 2);
    await press(slot("output1"));
    await choose("gravel", 3);
    await page.waitForTimeout(300);
    await shot(page, phone ? "recipe-phone" : "recipe");
    await confirm();
    await recipes.waitFor({ state: "hidden" });
    assert.match(await panel.locator(".recipe-row small").textContent(), /^粉碎机 · /);
    if (phone) await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
    const body = page.locator('.package-shell [data-ui-control="body"]').first();
    await body.locator('[data-ui-control="recipe_0"]').waitFor();
    assert.equal(await body.locator('[data-ui-control="station"]').innerText(), "粉碎机");
    assert.equal(await body.locator('[data-ui-control="item_output1_count"]').innerText(), "3");
    await page.waitForTimeout(400);
    await shot(page, phone ? "detail-phone" : "detail");

    // Removing a slot takes its item along, and one step brings both back.
    await press(page.locator("[data-detail-recipe]"));
    await press(recipes.locator("[data-station-edit]"));
    await station.waitFor();
    assert.equal(await station.locator("[data-station-delete]").count(), 0);
    await press(items("output").first());
    await press(station.locator("[data-station-remove]"));
    await confirm();
    await station.waitFor({ state: "hidden" });
    assert.match(await slot("output").getAttribute("aria-label"), /砂砾/);
    assert.equal(await slot("output1").count(), 0);
    await page.getByRole("dialog").last().getByRole("button", { name: "取消", exact: true }).click();
    await body.locator('[data-ui-control="item_output1_count"]').waitFor({ state: "hidden" });
    if (!phone) {
      await page.keyboard.press("Control+z");
      await body.locator('[data-ui-control="item_output1_count"]').waitFor();
      // The journal shows it too, after a reload that reads the picture back.
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "外观", exact: true }).click();
      await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
      await page.locator(".graph-embedded [data-journal-node]").first().waitFor();
      await page.waitForTimeout(1500);
      await page.reload();
      await page.locator('.graph-embedded [data-quest="ready"]').dblclick();
      const row = page.locator('[data-journal-recipe="0"]');
      await row.waitFor();
      await page.waitForFunction(() => {
        const canvas = document.querySelector('[data-journal-recipe="0"] canvas');
        const data = canvas?.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        return data && Array.from({ length: data.length / 4 }, (_, i) => i * 4).some(i => data[i] === 51 && data[i + 1] === 102 && data[i + 2] === 204);
      });
      await shot(page, "journal");
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
