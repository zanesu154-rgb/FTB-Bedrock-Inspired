import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";
import { structureFile } from "../structure-fixture.mjs";

// The editor of guide books (docs/spec/guide-book.md §4).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  if (!process.env.REAL_ART) await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
  await skipStartupDialogs(page);
  const origin = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
  await page.goto(origin);
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/guide-${name}.png` }); };
  const dialog = page.locator("dialog[open]").last();
  const create = async () => {
    await page.locator(".main-menu > summary").click();
    await page.locator('[data-tour="new-project"]').click();
  };

  // Not offered before the release.
  await create();
  assert.equal(await dialog.locator('option[value="guide"]').count(), 0);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await page.goto(origin + "?guide");
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  await create();
  await dialog.locator("select").first().selectOption("guide");
  await dialog.getByRole("button", { name: "新建", exact: true }).click();
  const book = page.locator('[data-guide-place]'), tree = page.locator(".guide-tree"), settings = page.locator(".guide-settings");
  await book.waitFor();

  // Texts are written on the page itself.
  const write = async (target, text, key) => {
    await target.click();
    await book.locator("textarea").fill(text);
    if (key) await page.keyboard.press(key); else await page.locator(".guide-stage").click({ position: { x: 3, y: 3 } });
    await book.locator("textarea").waitFor({ state: "detached" });
  };
  await write(book.locator(".guide-title button"), "工业入门", "Enter");
  await write(book.locator(".guide-intro > button"), "从第一台机器到自动化。");
  assert.match(await tree.locator(".tree-entry").first().innerText(), /工业入门/);

  await tree.getByRole("button", { name: /添加分类/ }).click();
  await tree.locator(".tree-rename").fill("电力");
  await page.keyboard.press("Enter");
  await tree.getByRole("button", { name: /添加条目/ }).last().click();
  await tree.locator(".tree-rename").fill("发电机");
  await page.keyboard.press("Enter");
  assert.equal(await book.getAttribute("data-guide-place"), "entry");

  // A long text goes over the edge. One press takes the rest to the next page.
  const long = Array.from({ length: 30 }, (_, i) => `第${i + 1}句说明发电机怎样工作。`).join("");
  await write(book.locator('[data-guide-page="0"] > .guide-text').first(), long);
  assert.equal(await book.locator(".guide-reading[data-over]").count(), 1);
  assert.match(await page.locator(".issue-count").innerText(), /警告/);
  // The field, the page and the pack break lines at the same places.
  assert.deepEqual(await book.locator('[data-guide-page="0"] > .guide-text').first().evaluate(async (text, letters) => {
    await document.fonts.ready;
    const context = document.createElement("canvas").getContext("2d");
    context.font = '80px "Guide Latin", "Guide CJK"';
    return letters.map(letter => Math.round(context.measureText(letter).width) / 10);
  }, ["a", "i", "l", "t", "@", " ", "机", "。"]), [6, 2, 3, 4, 7, 4, 8, 8]);
  await shot("over");
  while (await book.locator(".guide-move").count()) await book.locator(".guide-move").first().click();
  await page.locator(".guide-strip > button").first().click();
  assert.equal(await book.locator('[data-guide-page="1"] > .guide-text').count(), 1);

  // The arrow leads to two empty pages. They stay only when something is written there.
  const spreads = () => page.locator(".guide-strip > button").count();
  const before = await spreads();
  await page.locator(".guide-strip > button").last().click();
  if (await book.locator(".guide-next").count()) {
    await book.locator(".guide-next").click();
    assert.equal(await spreads(), before + 1);
    await book.locator(".guide-prev").click();
    assert.equal(await spreads(), before);
    await book.locator(".guide-next").click();
  }
  const blank = book.locator("[data-guide-new]").first(), blankPage = await blank.getAttribute("data-guide-new");
  await blank.click();
  await page.locator(".guide-stage").click({ position: { x: 3, y: 3 } });
  assert.equal(await blank.getAttribute("data-guide-new"), blankPage);
  await write(blank, "最后一页");
  const add = async kind => {
    await book.locator(`[data-guide-page="${blankPage}"] .guide-plus`).click();
    await page.getByRole("menuitem", { name: kind, exact: true }).click();
  };
  await add("分隔线");
  assert.equal(await book.locator(".guide-line").count(), 1);
  await add("文字");
  await book.locator("textarea").fill("§l注意§r：先接地。");
  await page.locator(".guide-stage").click({ position: { x: 3, y: 3 } });
  await settings.getByRole("button", { name: "居中" }).click();
  assert.equal(await book.locator("button.guide-centred").evaluate(text => getComputedStyle(text).textAlign), "center");
  await shot("entry");

  // Recipes and pictures, on two new pages.
  await book.locator(".guide-next").click();
  const fresh = await book.locator("[data-guide-new]").first().getAttribute("data-guide-new"), spot = book.locator(`[data-guide-page="${fresh}"]`);
  const menu = async (target, name) => { await target.click(); await page.getByRole("menuitem", { name, exact: true }).click(); };
  await menu(spot.locator(".guide-plus"), "配方");
  const recipes = page.locator("[data-recipe-dialog]"), list = page.getByRole("dialog", { name: "从原版或附属包选择" });
  const choose = async (word, id) => {
    await recipes.locator("[data-recipe-list]").click();
    await list.locator("[data-recipe-search]").fill(word);
    await list.locator(`[data-recipe-source="${id}"]`).click();
    await list.waitFor({ state: "detached" });
  };
  await choose("铁镐", "minecraft:iron_pickaxe");
  await recipes.locator("[data-recipe-add]").click();
  await choose("迅捷药水", "minecraft:potion@swiftness");
  await page.getByRole("dialog").last().getByRole("button", { name: "确认", exact: true }).click();
  assert.deepEqual(await spot.locator(".guide-block").evaluateAll(blocks => blocks.map(block => [block.offsetWidth, block.offsetHeight])), [[142, 71], [142, 77]]);
  assert.match(await spot.innerText(), /酿造台/);
  const other = book.locator(`[data-guide-page="${Number(fresh) + 1}"]`);
  await menu(other.locator(".guide-plus"), "图片");
  const pixels = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 300, height: 200 }), context = canvas.getContext("2d");
    context.fillStyle = "#3b7a57"; context.fillRect(0, 0, 300, 200); context.fillStyle = "#e0b040"; context.fillRect(40, 60, 120, 80);
    return canvas.toDataURL().split(",")[1];
  });
  const crop = page.locator("dialog[open]", { has: page.locator("[data-station-crop]") });
  await crop.locator("input[type=file]").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: Buffer.from(pixels, "base64") });
  await crop.getByRole("button", { name: "使用这部分" }).click();
  const image = other.locator('[data-guide-block="image"] img');
  await image.waitFor();
  assert.deepEqual(await image.evaluate(img => [img.offsetWidth, img.offsetHeight, img.naturalWidth]), [126, 84, 300]);
  const caption = settings.locator(".guide-chosen textarea");
  await caption.fill("发电机的位置");
  await caption.blur();
  assert.equal(await other.locator(".guide-block-caption").innerText(), "发电机的位置");
  await settings.locator('.guide-chosen input[type="range"]').focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
  assert.deepEqual(await image.evaluate(img => [img.offsetWidth, img.offsetHeight]), [120, 80]);
  await shot("blocks");
  await menu(spot.locator("[data-guide-block]").first(), "下移");
  assert.match(await spot.locator("[data-guide-block]").first().innerText(), /酿造台/);
  await page.keyboard.press("Control+z");
  // The arrow stays on the cover until the book is as long as it can be.
  assert.equal(await book.locator(".guide-next").count(), 1);
  const edge = await book.evaluate(cover => { const arrow = cover.querySelector(".guide-next img").getBoundingClientRect(), whole = cover.getBoundingClientRect(); return (arrow.bottom - whole.top) / whole.width * 320; });
  assert.ok(edge > 206 && edge < 210, edge);

  // Blocks, laid layer by layer beside the book.
  await book.locator(".guide-next").click();
  const blockPage = book.locator(`[data-guide-page="${Number(fresh) + 2}"]`), lay = settings.locator("[data-structure-editor]");
  await menu(blockPage.locator(".guide-plus"), "立体方块图");
  await lay.waitFor();
  const pickBlock = async id => {
    await lay.locator("[data-structure-add]").click();
    await dialog.locator('[data-tour="resource-search"]').fill(id);
    await page.keyboard.press("Enter");
    await dialog.waitFor({ state: "detached" });
  };
  await pickBlock("minecraft:stone_bricks");
  const place = i => lay.locator("[data-structure-cell]").nth(i);
  const drag = async (...path) => {
    for (const [step, i] of path.entries()) {
      const { x, y, width, height } = await place(i).boundingBox();
      await page.mouse.move(x + width / 2, y + height / 2, { steps: 3 });
      if (!step) await page.mouse.down();
    }
    await page.mouse.up();
  };
  const filled = () => lay.locator("[data-structure-cell]:not([data-below]) > *").count();
  await drag(0, 1, 2, 5, 8, 7, 6, 3);
  assert.equal(await filled(), 8);
  await place(4).click();
  await place(4).click();
  assert.equal(await filled(), 8);
  await lay.getByRole("button", { name: "复制这一层", exact: true }).click();
  assert.equal(await lay.locator("[data-structure-layer]").innerText(), "第 2 层（共 4 层）");
  assert.equal(await filled(), 8);
  await pickBlock("minecraft:furnace");
  await place(5).click();
  await lay.locator("[data-structure-eraser]").click();
  await place(7).click();
  assert.equal(await filled(), 7);
  // Flat icons are not offered.
  await lay.locator("[data-structure-add]").click();
  await dialog.locator('[data-tour="resource-search"]').fill("minecraft:wooden_door");
  await page.keyboard.press("Enter");
  assert.equal(await dialog.count(), 1);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await lay.getByRole("button", { name: "上一层", exact: true }).click();
  await pickBlock("minecraft:oak_slab");
  await drag(0, 1, 2);
  assert.equal(await lay.locator("[data-structure-cell][data-below]").count(), 4);
  assert.equal(await blockPage.locator('[data-guide-block="structure"] canvas').count(), 1);
  await shot("structure");
  await page.keyboard.press("Control+z");
  assert.equal(await filled(), 0);
  await page.keyboard.press("Control+Shift+z");

  // A building from the game takes the place of the blocks.
  const importFile = buffer => lay.locator("[data-structure-file]").setInputFiles({ name: "house.mcstructure", mimeType: "application/octet-stream", buffer: Buffer.from(buffer) });
  await importFile(structureFile([12, 1, 1], [["minecraft:stone"]], () => 0));
  assert.match(await lay.getByRole("alert").innerText(), /12×1×1/);
  assert.equal(await filled(), 3);
  await importFile(structureFile([4, 3, 4], [["minecraft:air"], ["minecraft:cobblestone"], ["minecraft:oak_log", { pillar_axis: "x" }], ["minecraft:torch"]], (x, y, z) => y === 0 ? 1 : x === 0 && y === 1 ? 2 : x === 3 && z === 3 && y === 1 ? 3 : 0, "2z"));
  await lay.getByText(/没有放进来.*火把/).waitFor();
  await lay.getByText(/仍与原来不同：橡木原木/).waitFor();
  assert.equal(await lay.locator("[data-structure-layer]").innerText(), "第 1 层（共 2 层）");
  assert.equal(await filled(), 16);
  await shot("import");
  await page.keyboard.press("Control+z");

  // Contents with rows of the author's choice.
  await tree.locator(".tree-entry").first().click();
  await settings.locator(".guide-rows select").first().selectOption("1");
  // The plus takes the cell behind the last icon.
  assert.deepEqual(await book.locator(".guide-names > div").evaluateAll(rows => rows.map(row => row.children.length)), [1, 2]);
  // The other plus starts a new row.
  await book.locator(".guide-names > .guide-plus").click();
  await page.keyboard.press("Escape");
  await book.locator('[data-guide-text]').first().waitFor();
  await tree.locator(".tree-entry").first().click();
  assert.deepEqual(await book.locator(".guide-names > div").evaluateAll(rows => rows.map(row => row.children.length)), [1, 1, 2]);
  await shot("rows");
  await page.keyboard.press("Control+z");
  // A word without spaces breaks as it does in the field, and the heading can be renamed.
  await write(book.locator(".guide-intro > button"), "h".repeat(260));
  assert.ok(await book.locator(".guide-intro > button > span").count() > 10);
  assert.equal(await book.locator(".guide-cut").count(), 1);
  for (const text of ["a".repeat(200), "The generator turns water into steam, which turns the wheel (slowly). Self-made parts won't last!",
    "第1台机器（蒸汽机）需要16个铁锭、4块玻璃和一桶水，放好以后点燃它，等温度升到100℃再接上管道。", "用iron_ingot合成，见「工作台」：每次2个，illustrated till 10%。"]) {
    await book.locator(".guide-intro > button").click();
    await book.locator("textarea").fill(text);
    const rows = await book.locator("textarea").evaluate(field => field.scrollHeight / 20);
    await page.locator(".guide-stage").click({ position: { x: 3, y: 3 } });
    assert.equal(await book.locator(".guide-intro > button > span").count(), rows, text);
  }
  await write(book.locator(".guide-intro > button"), "h".repeat(260));
  // Writing the heading leaves everything below it where it is.
  const rule = book.locator(".guide-names > hr"), ruleTop = (await rule.boundingBox()).y;
  await book.locator(".guide-heading").click();
  await book.locator("textarea").waitFor();
  assert.equal((await rule.boundingBox()).y, ruleTop);
  await page.keyboard.press("Escape");
  await write(book.locator(".guide-heading"), "章节", "Enter");
  assert.equal(await book.locator(".guide-heading").innerText(), "章节");
  await shot("home");
  await book.locator('.guide-names button[title="电力"]').click();
  assert.equal(await book.getAttribute("data-guide-place"), "category");
  await settings.getByRole("button", { name: "贴图式" }).click();
  await settings.getByRole("button", { name: "横式" }).click();
  await shot("category");

  // Deleting and undoing.
  await tree.locator(".tree-entry", { hasText: "电力" }).click({ button: "right" });
  page.once("dialog", box => box.accept());
  await page.getByRole("menuitem", { name: "删除", exact: true }).click();
  assert.equal(await tree.locator(".tree-entry", { hasText: "发电机" }).count(), 0);
  await page.keyboard.press("Control+z");
  await tree.locator(".tree-entry", { hasText: "发电机" }).waitFor();

  // Export, and the backup inside as a project.
  await page.locator('[data-tour="open-export"]').click();
  const confirm = dialog.getByRole("checkbox", { name: /确认带警告导出/ });
  const save = dialog.getByRole("button", { name: "下载", exact: true });
  await save.waitFor();
  if (await confirm.count()) await confirm.check();
  await shot("export");
  const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
  const bytes = await readFile(await download.path()), files = unzipSync(new Uint8Array(bytes));
  assert.ok(Object.keys(files).every(path => /^Guide_[BR]P\//.test(path)));
  assert.match(Buffer.from(files["Guide_RP/texts/zh_CN.lang"]).toString(), /=工业入门/);
  assert.ok(files["Guide_BP/btb_project.json"]);
  assert.deepEqual(Object.keys(files).filter(path => /tzgq_guide\/.+\/.+/.test(path)).map(path => path.split("/").at(-1).replace(/img_\w+/, "img")).sort(), ["brewing_narrow.png", "crafting.png", "img.png"]);
  await dialog.getByText(/已导出/).waitFor();
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await page.keyboard.press("Control+o");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "guide.mcaddon", mimeType: "application/octet-stream", buffer: bytes });
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await tree.locator(".tree-entry", { hasText: "发电机" }).waitFor();

  // It is still a guide after a reload, and quests come back with their own project.
  await page.reload();
  await tree.locator(".tree-entry", { hasText: "工业入门" }).waitFor();

  // A phone keeps the size of the book while and after the keyboard is open.
  const phone = await (await browser.newContext({ locale: "zh-CN", viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })).newPage();
  phone.setDefaultTimeout(20000);
  phone.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(phone);
  await phone.goto(origin + "?guide");
  await phone.locator('[data-quest="ready"] svg').first().waitFor();
  await phone.locator(".main-menu > summary").click();
  await phone.locator('[data-tour="new-project"]').click();
  await phone.locator("dialog[open] select").first().selectOption("guide");
  await phone.locator("dialog[open]").getByRole("button", { name: "新建", exact: true }).click();
  const small = phone.locator("[data-guide-place]");
  await small.waitFor();
  const width = async () => Math.round((await small.boundingBox()).width);
  const full = await width();
  assert.ok(full >= 320);
  const snap = async name => { if (process.env.BOARD_SHOTS) await phone.screenshot({ path: `${process.env.BOARD_SHOTS}/guide-phone-${name}.png` }); };
  await snap("home");
  await small.locator(".guide-plus").tap();
  await phone.getByRole("menuitem", { name: "添加条目", exact: true }).tap();
  await small.locator("textarea").waitFor();
  await phone.setViewportSize({ width: 360, height: 400 });
  await phone.waitForTimeout(400);
  assert.equal(await width(), full);
  assert.equal(await phone.locator("#tree-panel").isVisible(), true);
  await snap("writing");
  await small.locator("textarea").fill("发电机");
  await phone.keyboard.press("Enter");
  await phone.setViewportSize({ width: 360, height: 740 });
  await phone.waitForTimeout(700);
  assert.equal(await width(), full);
  await snap("entry");
  await phone.locator(".phone-tabs button").last().tap();
  await phone.locator(".guide-settings textarea, .guide-part > button").first().tap();
  await phone.locator(".guide-settings textarea").first().tap();
  await phone.setViewportSize({ width: 360, height: 400 });
  await phone.waitForTimeout(400);
  assert.equal(await small.isVisible(), false);
  assert.ok((await phone.locator(".guide-settings textarea").first().boundingBox()).height > 60);
  await snap("panel");
  await phone.setViewportSize({ width: 360, height: 740 });
  await phone.waitForTimeout(700);
  await small.locator('[data-guide-page="0"] .guide-plus').tap();
  await phone.getByRole("menuitem", { name: "立体方块图", exact: true }).tap();
  const lay2 = phone.locator("[data-structure-editor]");
  await lay2.locator("[data-structure-cell]").nth(4).tap();
  await phone.locator('dialog[open] [data-tour="resource-search"]').fill("minecraft:glass");
  await phone.keyboard.press("Enter");
  await lay2.locator("[data-structure-cell]").nth(4).tap();
  assert.equal(await lay2.locator("[data-structure-cell] > *").count(), 1);
  await lay2.locator(".guide-structure-grid").scrollIntoViewIfNeeded();
  await snap("structure");
  // Lying down the book stands beside the panel.
  await phone.setViewportSize({ width: 740, height: 360 });
  await phone.waitForTimeout(700);
  await snap("landscape");
  await phone.setViewportSize({ width: 360, height: 740 });

  // The sample explains the editor.
  await phone.locator(".main-menu > summary").click();
  await phone.locator('[data-tour="new-project"]').click();
  await phone.locator("dialog[open] select").first().selectOption("guideSample");
  await phone.locator("dialog[open]").getByRole("button", { name: "新建", exact: true }).click();
  await small.locator('button[title="放图"]').tap();
  await small.locator('button[title="立体方块图"]').tap();
  assert.equal(await small.locator('[data-guide-block="structure"] canvas').count(), 1);
  assert.equal(await phone.locator(".issue-dot").innerText(), "✓");
  await snap("sample");
  assert.deepEqual(errors, []);
  if (process.env.KEEP_GUIDE) await (await import("node:fs/promises")).writeFile(process.env.KEEP_GUIDE, bytes);
} finally {
  await browser.close();
  await server.close();
}
