import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The journal book, the sidebar and the flowchart stay in step; see docs/spec/journal-layout.md §7.1.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1600, height: 900 } });
  page.setDefaultTimeout(15000);
  // Stand-in Release art: the entity icon must win over the generic condition icon.
  const variants = JSON.parse(await readFile("src/editor/entityArtVariants.json", "utf8"));
  await page.route("**/editor-art/index.json", route => route.fulfill({
    json: { items: [], blocks: [], entities: [...Object.values(variants).flat(), "pig", "zombie", "husk"] },
  }));
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    canvas.getContext("2d").fillRect(0, 0, 64, 64);
    return canvas.toDataURL().split(",")[1];
  });
  await page.route("**/editor-art/entities/*.png", route => route.fulfill({ contentType: "image/png", body: Buffer.from(png, "base64") }));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const button = name => page.getByRole("button", { name, exact: true });
  const canvas = page.locator(".graph-embedded");
  await canvas.locator('[data-quest="ready"]').waitFor();

  const downloading = page.waitForEvent("download");
  await page.keyboard.press("Control+S");
  const path = "/tmp/journal-sync.json";
  await (await downloading).saveAs(path);
  const backup = JSON.parse(await readFile(path, "utf8"));
  const campaign = backup.config.campaigns[0];
  const [first] = [...campaign.chapters].sort((a, b) => a.order - b.order);
  const quest = campaign.quests.find(entry => entry.id === "ready");
  const add = (id, chapterId, pageId) => campaign.quests.push({ ...structuredClone(quest), id, chapterId, pageId, deps: [] });
  campaign.chapterGroups = [{ id: "group_x", titleKey: "tzgq.campaign.trail.group_x" }];
  first.pages.push({ ...structuredClone(first.pages[0]), id: "second_page", edges: [] });
  campaign.chapters.push({ ...structuredClone(first), id: "chapter_x", titleKey: "tzgq.campaign.trail.chapter_x", order: 99, group: "group_x",
    pages: ["page_x", "page_empty"].map(id => ({ ...structuredClone(first.pages[0]), id, edges: [] })) });
  campaign.quests.find(entry => entry.chapterId === first.id && entry.pageId === first.pages[0].id && entry.deps.length).hideIncomingEdges = true;
  add("page_two", first.id, "second_page");
  add("other", "chapter_x", "page_x");
  Object.assign(campaign.quests.at(-1), { titleKey: "tzgq.campaign.trail.other",
    conditions: [
      { id: "meet", type: "interact_entity", entityId: "minecraft:pig", count: 1 },
      { id: "hunt", type: "kill", entityId: "minecraft:zombie", entityIds: ["minecraft:husk"], count: 1 }],
    icon: "minecraft:villager_v2", frameSize: 56 });
  for (const bucket of Object.values(backup.lang)) Object.assign(bucket, { "tzgq.campaign.trail.group_x": "分组甲", "tzgq.campaign.trail.chapter_x": "第二章节",
    "tzgq.campaign.trail.other": "圆石生成器（等级1）" });
  await writeFile(path, JSON.stringify(backup));
  await page.keyboard.press("Control+O");
  await page.locator('dialog[open] input[type="file"]').setInputFiles(path);
  await page.locator("dialog[open]").getByRole("button", { name: "导入", exact: true }).click();
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  await button("外观").click();
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");

  // The flowchart is titled with its chapter and drags by single units.
  const title = page.locator(".journal-canvas-title");
  await title.waitFor();
  await canvas.locator("[data-journal-node]").first().waitFor();
  if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/flow.png` });
  const hidden = canvas.locator("[data-hidden-edge]").first();
  assert.deepEqual(await hidden.evaluate(el => [getComputedStyle(el).stroke, el.getAttribute("stroke-width")]), ["rgb(110, 82, 58)", "1"]);
  const chapterName = await title.innerText();
  assert.notEqual(chapterName, "流程图");
  const node = canvas.locator('[data-quest="ready"]');
  const start = await node.boundingBox();
  const position = () => node.evaluate(el => el.getAttribute("transform").match(/-?[\d.]+/g).map(Number));
  const from = await position();
  const unit = (await page.locator("[data-journal-flow-shell]").boundingBox()).width / 320;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 10 * unit, start.y + start.height / 2 + 10 * unit, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const moved = (await position()).map((value, i) => value - from[i]);
  assert.ok(moved.some(value => value % 6), JSON.stringify(moved));
  await page.keyboard.press("Control+Z");

  await node.dblclick();
  const book = page.locator(".package-viewport:not([inert]) .journal-book");
  const tree = page.locator(".editor-tree");
  const active = tree.locator(".tree-entry.active");
  const showing = id => book.locator(`[data-journal-detail="${id}"]`).waitFor();
  await showing("ready");
  await page.locator('[data-preview-ready="true"]').waitFor();

  // Changing page inside the book never replaces it with a loading message.
  await page.evaluate(() => {
    window.flashes = 0;
    new MutationObserver(() => {
      if (document.querySelector(".detail-preparing, .preview-message") || !document.querySelector(".journal-book")) window.flashes++;
    }).observe(document.querySelector(".canvas-content"), { childList: true, subtree: true });
  });
  await tree.getByRole("button", { name: "分组甲" }).click();
  assert.equal(await tree.getByRole("button", { name: "第二章节" }).count(), 0);
  for (const mode of ["编辑", "玩家视角"]) {
    if (mode === "玩家视角") {
      await button(mode).click();
      await book.locator(".journal-buttons").waitFor();
      // The bookmark picked in the sidebar stays out in the other view.
      await book.locator('.journal-ribbon[aria-pressed="true"][data-journal-ribbon="chapter_x"]').waitFor();
      await tree.locator(".tree-campaign").first().locator(".tree-entry").first().click();
    }
    await book.locator('[data-journal-quest="page_two"]').click();
    await showing("page_two");
    assert.equal(await active.getAttribute("title"), "second_page");
    // From the book to the sidebar: a folded group opens.
    await book.locator('[data-journal-ribbon="chapter_x"]').click();
    await showing("other");
    await tree.locator('.tree-entry.active[title="page_x"]').waitFor();
    // From the sidebar to the book, which also leaves the other chapter's range.
    await tree.locator(`.tree-entry[title="${chapterName}"]`).click();
    await showing("ready");
    await tree.locator('.tree-entry[title="second_page"]').click();
    await showing("page_two");
    const pressed = book.locator('.journal-ribbon[aria-pressed="true"]');
    assert.equal(await pressed.getAttribute("data-journal-ribbon"), first.id);
    // A series shows every quest with all bookmarks in; a page pulls its chapter's bookmark out, uncut.
    await tree.locator(".tree-campaign").first().locator(".tree-entry").first().click();
    await showing("ready");
    assert.equal(await pressed.count(), 0);
    assert.equal(await book.locator('[data-journal-quest="other"]').count(), 1);
    await tree.locator('.tree-entry[title="page_x"]').click();
    await showing("other");
    assert.equal(await pressed.getAttribute("data-journal-ribbon"), "chapter_x");
    const inside = await pressed.evaluate(el => el.getBoundingClientRect().left - el.closest(".package-scaled").getBoundingClientRect().left);
    assert.ok(inside >= 0, String(inside));
    assert.deepEqual(await book.locator('[data-journal-quest="other"] .journal-name > span').allInnerTexts(), ["圆石生成器", "（等级1）"]);
    const art = index => book.locator(".journal-condition .journal-slot img").nth(index).getAttribute("src");
    assert.match(await art(0), /editor-art\/entities\/pig\.png/);
    // Any-of targets and the villager's variants rotate.
    const rotates = async read => {
      const seen = new Set();
      for (let i = 0; i < 24 && seen.size < 2; i++) { seen.add(await read()); await page.waitForTimeout(150); }
      assert.equal(seen.size, 2, [...seen].join());
    };
    await rotates(() => art(1));
    await rotates(() => book.locator(".journal-icon img").getAttribute("src"));
    if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/scope-${mode === "编辑" ? "edit" : "player"}.png` });
    await page.waitForTimeout(1200);
    if (mode === "编辑") assert.equal(await page.evaluate(() => window.flashes), 0);
  }
  await button("编辑").click();
  await page.locator("[data-journal-flow-shell]").waitFor();
  assert.equal(await title.innerText(), "第二章节");
  // Icons grow with the node and rotate on the flowchart too.
  const nodeIcon = canvas.locator('[data-quest="other"] .journal-node-icon');
  assert.equal(await nodeIcon.getAttribute("width"), "32");
  const firstArt = await nodeIcon.getAttribute("href");
  await page.waitForFunction(href => document.querySelector('[data-quest="other"] .journal-node-icon')?.getAttribute("href") !== href, firstArt);
  await page.locator(".journal-canvas-close").click();
  await showing("other");
  await tree.locator('.tree-entry[title="page_empty"]').click();
  await page.locator("[data-journal-flow-shell]").waitFor();

  // Browser zoom changes both the CSS viewport and the pixel ratio; the book keeps its physical size.
  await tree.locator('.tree-entry[title="page_x"]').click();
  await page.locator(".journal-canvas-close").click();
  await showing("other");
  await tree.locator('.tree-entry[title="page_x"]').click();
  await book.locator('.journal-ribbon[aria-pressed="true"]').waitFor();
  const cdp = await page.context().newCDPSession(page);
  const sizes = [];
  for (const zoom of [1, 1.1, 1.25]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: Math.round(1920 / zoom), height: Math.round(950 / zoom), deviceScaleFactor: zoom, mobile: false,
    });
    await page.waitForTimeout(500);
    const { width } = await book.boundingBox();
    if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/zoom-${zoom}.png` });
    sizes.push(Math.round(width * zoom / 320 * 100) / 100);
  }
  console.log("Device pixels per unit", sizes);
  assert.ok(sizes[1] >= sizes[0] && sizes[2] >= sizes[0], JSON.stringify(sizes));

  // Phone: book and flowchart use the same frame, and nothing that sticks out is cut.
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await page.setViewportSize({ width: 360, height: 700 });
  await page.waitForTimeout(800);
  await page.locator(".canvas-zoom").selectOption("book");
  await page.waitForTimeout(500);
  const shot = async name => {
    if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/${name}.png` });
  };
  await shot("phone-book");
  const phoneBook = await book.boundingBox();
  assert.equal(phoneBook.width, 320);
  for (const part of [".journal-ribbon[aria-pressed=true]", ".journal-clip"]) {
    assert.ok(await book.locator(part).evaluate(el => {
      const box = el.getBoundingClientRect(), frame = el.closest(".package-viewport").getBoundingClientRect();
      return box.left >= frame.left && box.top >= frame.top;
    }), part);
  }
  // The soft keyboard shortens the window. The book keeps its size while typing and afterwards.
  await book.locator(".journal-heading-title button").click();
  await book.locator("input.detail-inline").waitFor();
  await page.setViewportSize({ width: 360, height: 414 });
  await page.waitForTimeout(400);
  assert.equal((await book.boundingBox()).width, 320);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 360, height: 700 });
  await page.waitForTimeout(700);
  assert.equal((await book.boundingBox()).width, 320);
  await book.locator(".journal-close").click();
  const flow = page.locator("[data-journal-flow-shell]");
  await flow.waitFor();
  await page.waitForTimeout(500);
  await shot("phone-flow");
  const phoneFlow = await flow.boundingBox();
  assert.ok(Math.abs(phoneFlow.width - phoneBook.width) < 1, JSON.stringify({ phoneBook, phoneFlow }));
  console.log("journal sync passed");
} finally {
  await browser.close();
  await server.close();
}
