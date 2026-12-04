import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ base: "/FTB-Bedrock-Inspired/", preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const url = `http://127.0.0.1:${port}/FTB-Bedrock-Inspired/`;
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    mobile.setDefaultTimeout(8000);
    mobile.on("pageerror", (error) => console.error(error));
    await mobile.goto(url);
    const book = mobile.locator(".quest-book");
    await book.waitFor();
    for (const width of [360, 390, 430]) {
      await mobile.setViewportSize({ width, height: 844 });
      await mobile.waitForFunction(() => {
        const frame = document.querySelector(".quest-book");
        const { width, height } = frame.getBoundingClientRect();
        const expected = width * Number(frame.dataset.pageHeight) / Number(frame.dataset.pageWidth);
        return Math.abs(height - expected) <= 1 && document.documentElement.scrollWidth <= innerWidth;
      });
    }
    await mobile.setViewportSize({ width: 390, height: 844 });
    const node = mobile.locator('[data-quest="ready"]');
    const screenNode = await node.boundingBox();
    const frame = await book.boundingBox();
    assert(screenNode && frame && screenNode.y >= frame.y && screenNode.y + screenNode.height <= frame.y + frame.height);
    const worldPosition = await node.getAttribute("transform");

    await mobile.getByRole("button", { name: "项目 / 章节" }).tap();
    await mobile.locator("#tree-panel").waitFor();
    await mobile.getByRole("button", { name: "属性 / 校验" }).tap();
    await mobile.locator("#details-panel").waitFor();
    assert.equal(await mobile.locator("#tree-panel").isVisible(), false);
    await mobile.getByRole("button", { name: "收起" }).tap();
    await node.locator("svg").tap();
    await mobile.locator("#details-panel .inspector-quest").waitFor();
    await mobile.getByRole("button", { name: "收起" }).tap();

    await mobile.getByRole("button", { name: "更多" }).tap();
    await mobile.getByRole("button", { name: "导入备份" }).tap();
    await mobile.getByRole("dialog", { name: "导入备份" }).waitFor();
    await mobile.touchscreen.tap(5, 5);
    await mobile.getByRole("dialog", { name: "导入备份" }).waitFor({ state: "hidden" });

    const stage = mobile.locator(".quest-map-stage");
    const pinchBounds = await stage.boundingBox();
    const gesture = await mobile.context().newCDPSession(mobile);
    const midX = pinchBounds.x + pinchBounds.width / 2;
    const midY = pinchBounds.y + pinchBounds.height / 2;
    const fingers = (radius, shift) => [
      { x: midX + shift - radius, y: midY, id: 1 },
      { x: midX + shift + radius, y: midY, id: 2 },
    ];
    const world = stage.locator(".quest-map-svg > g");
    const beforePinch = await world.getAttribute("transform");
    await gesture.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(35, 0) });
    await gesture.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(62, 20) });
    await gesture.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.notEqual(await world.getAttribute("transform"), beforePinch);
    assert.equal(await node.getAttribute("transform"), worldPosition);
    await stage.focus();
    await mobile.keyboard.press("0");
    assert.equal(await world.getAttribute("transform"), beforePinch);

    const openExport = () => mobile.getByRole("button", { name: "导出附加包" }).tap();
    await openExport();
    const dialog = mobile.getByRole("dialog", { name: "导出 .mcaddon" });
    await dialog.waitFor();
    assert(await dialog.evaluate((element) => element.parentNode === document.body && document.body.style.overflow === "hidden"));
    await mobile.touchscreen.tap(5, 5);
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await mobile.evaluate(() => document.body.style.overflow), "");

    await openExport();
    await dialog.locator(".modal-body").evaluate((body) => {
      const content = document.createElement("div");
      content.style.height = "1200px";
      body.append(content);
    });
    assert(await dialog.locator(".modal-body").evaluate((body) => body.scrollHeight > body.clientHeight));
    const download = dialog.getByRole("button", { name: "下载" });
    const bounds = await download.boundingBox();
    assert(bounds && bounds.y + bounds.height <= 844);
    assert(await download.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === button;
    }));

    let releaseTemplate;
    const templateReady = new Promise((resolve) => { releaseTemplate = resolve; });
    await mobile.route("**/template/manifest.json", async (route) => {
      await templateReady;
      await route.continue();
    });
    const downloadEvent = mobile.waitForEvent("download");
    try {
      await download.tap();
      await dialog.getByRole("button", { name: "打包中…" }).waitFor();
      await mobile.touchscreen.tap(5, 5);
      assert(await dialog.isVisible());
    } finally {
      releaseTemplate();
    }
    const downloaded = await downloadEvent;
    assert.equal(downloaded.suggestedFilename(), "Graph Quests.mcaddon");
    const pack = await JSZip.loadAsync(await readFile(await downloaded.path()));
    assert(pack.file("Quests_BP/manifest.json") && pack.file("Quests_RP/manifest.json"));
    await dialog.getByText(/chest_screen.json 共 .*详情/).waitFor();
    await mobile.touchscreen.tap(5, 5);
    await dialog.waitFor({ state: "hidden" });

    await node.locator("svg").tap();
    await mobile.locator("#details-panel .inspector-quest").waitFor();
    const handle = await mobile.locator("#details-panel .bottom-panel-header").boundingBox();
    const session = await mobile.context().newCDPSession(mobile);
    const start = { x: handle.x + 20, y: handle.y + 10 };
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...start, y: start.y + 70 }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
    await mobile.locator("#details-panel").waitFor({ state: "hidden" });

    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await desktop.goto(url);
    await desktop.locator(".quest-book").waitFor();
    assert(await desktop.locator(".pack-col").isVisible());
    assert(await desktop.locator(".prop-col").isVisible());
    assert.equal(await desktop.locator(".mobile-panel-tabs").isVisible(), false);
    assert.equal(await desktop.locator('[data-quest="ready"]').getAttribute("transform"), worldPosition);
    const assertPageRatio = (w, h) => desktop.waitForFunction(({ w, h }) => {
      const book = document.querySelector(".quest-book");
      if (Number(book.dataset.pageWidth) !== w || Number(book.dataset.pageHeight) !== h) return false;
      const { width, height, x, y } = book.getBoundingClientRect();
      const parent = book.parentElement.getBoundingClientRect();
      const stage = book.querySelector(".quest-map-stage").getBoundingClientRect();
      const page = book.querySelector(".quest-page-boundary").getBoundingClientRect();
      return Math.abs(height - width * h / w) <= 1 && Math.abs(page.height - page.width * h / w) <= 1 &&
        Math.abs(x + width / 2 - parent.x - parent.width / 2) <= 1 &&
        Math.abs(y + height / 2 - parent.y - parent.height / 2) <= 1 &&
        Math.abs(page.y + page.height / 2 - stage.y - stage.height / 2) <= 1 &&
        Math.abs(page.x + page.width / 2 - stage.x - stage.width / 2) <= 1;
    }, { w, h });
    await assertPageRatio(158, 120);
    const readyFrame = await desktop.locator('[data-quest="ready"] .node-frame').getAttribute("href");
    assert.match(readyFrame, /background_uncomplete_circle\.png$/);
    await desktop.getByRole("button", { name: "包内预览" }).click();
    const readyButton = desktop.getByRole("button", { name: "Set Out", exact: true });
    assert.equal(await readyButton.evaluate((button) => button.parentElement.querySelector(".tzgq-frame").dataset.texture),
      "textures/tzgq/start_frame_normal_active");
    await desktop.getByRole("button", { name: "编辑", exact: true }).click();

    await desktop.getByRole("button", { name: "layout_demo", exact: true }).click();
    await assertPageRatio(512, 200);
    await desktop.setViewportSize({ width: 1280, height: 760 });
    await assertPageRatio(512, 200);
    const heightField = desktop.getByLabel("高度", { exact: true });
    await heightField.fill("220");
    await heightField.blur();
    await assertPageRatio(512, 220);
    await heightField.fill("200");
    await heightField.blur();
    await assertPageRatio(512, 200);
    assert.equal(await desktop.locator("[data-quest]").count(), 23);
    const firstDemo = desktop.locator('[data-quest="demo_1_1"]');
    await firstDemo.locator("svg").click();
    assert.equal(await firstDemo.locator(".node-ring circle").count(), 1);
    assert.match(await firstDemo.locator(".node-frame").getAttribute("href"), /background_uncomplete_circle\.png$/);
    await firstDemo.locator(".node-artwork").hover();
    assert.equal(await firstDemo.locator(".node-hover").evaluate((image) => getComputedStyle(image).opacity), "0.38");
    await desktop.getByRole("button", { name: "可领", exact: true }).click();
    assert.equal(await firstDemo.locator(".node-badge").getAttribute("x"), "24");
    await desktop.getByRole("button", { name: "按依赖", exact: true }).click();
    const editorLines = await desktop.locator(".quest-map-svg [data-edge]").evaluateAll((lines) => lines.map((line) => line.getAttribute("points")));
    assert.equal(editorLines.length, 20);
    if (process.env.SCREENSHOT_DIR) {
      await desktop.locator(".quest-book").screenshot({ path: `${process.env.SCREENSHOT_DIR}/layout-demo-editor.png` });
    }
    await desktop.getByRole("button", { name: "包内预览" }).click();
    const shell = desktop.locator(".package-shell");
    await shell.waitFor();
    const previewEdges = shell.locator('[data-texture^="textures/tzgq/edge_"]');
    assert.equal(await previewEdges.count(), editorLines.length);
    const firstEdge = await previewEdges.first().evaluate(async (node) => ({
      name: node.dataset.texture,
      bytes: Array.from(new Uint8Array(await fetch(node.querySelector("image").getAttribute("href")).then((result) => result.arrayBuffer()))),
    }));
    assert.deepEqual(new Uint8Array(firstEdge.bytes), await pack.file(`Quests_RP/${firstEdge.name}.png`).async("uint8array"));
    await desktop.getByLabel("显示控件边界").check();
    assert.equal(await shell.locator(".tzgq-canvas").evaluate((item) => getComputedStyle(item).outlineStyle), "solid");
    await desktop.getByLabel("显示控件边界").uncheck();
    assert.equal(await shell.locator(".package-node").count(), 23);
    await desktop.setViewportSize({ width: 390, height: 844 });
    await desktop.waitForFunction(() => {
      const shell = document.querySelector(".package-shell");
      const viewport = shell.closest(".package-viewport").getBoundingClientRect();
      const bounds = shell.getBoundingClientRect();
      return Number.isInteger(Number(shell.dataset.packageScale)) &&
        bounds.width <= viewport.width + 1 && bounds.height <= viewport.height + 1 &&
        Math.abs(bounds.y + bounds.height / 2 - viewport.y - viewport.height / 2) <= 1;
    });
    await desktop.setViewportSize({ width: 1440, height: 900 });
    await desktop.getByRole("combobox", { name: "预览语言" }).selectOption("zh_CN");
    const chapterNames = shell.locator(".package-chapter span");
    assert(await chapterNames.evaluateAll((items) => items.every((item) => item.scrollWidth <= item.clientWidth)));
    const sidebar = shell.locator(".tzgq-sidebar");
    assert.equal(await sidebar.getAttribute("data-texture"), "textures/tzgq/start_sidebar");
    assert.equal(await shell.locator(".tzgq-canvas").evaluate((item) => getComputedStyle(item).overflow), "hidden");
    assert.equal(await shell.locator("[data-ui-control=tzgq_canvas_tiles]").count(), 0);
    assert.equal(await shell.locator(".package-node").first().evaluate((item) => getComputedStyle(item.parentElement).overflow), "hidden");
    await desktop.getByLabel("GUI 缩放").selectOption("2");
    assert.equal(await shell.getAttribute("data-package-scale"), "2");
    await desktop.getByLabel("屏幕模拟").selectOption("2400x1080");
    await desktop.getByLabel("GUI 缩放").selectOption("3");
    assert.match(await desktop.locator(".simulation-controls output").textContent(), /800 × 360/);
    await desktop.getByLabel("屏幕模拟").selectOption("1280x720");
    assert.match(await desktop.locator(".simulation-controls output").textContent(), /放不下/);
    await desktop.getByLabel("屏幕模拟").selectOption("1920x1080");
    await desktop.getByRole("button", { name: "素材检视" }).click();
    await desktop.locator(".texture-inspector section", { hasText: "start_sidebar" }).locator(".json-ui-texture").waitFor();
    await desktop.getByRole("button", { name: "素材检视" }).click();
    await desktop.getByRole("combobox", { name: "预览语言" }).selectOption("en_US");
    await desktop.getByLabel("叠图对比").check();
    await desktop.getByLabel("游戏截图").setInputFiles({
      name: "game.png", mimeType: "image/png", buffer: await shell.screenshot(),
    });
    await desktop.getByLabel("差异高亮").check();
    await desktop.locator(".screenshot-overlay").waitFor();
    await desktop.reload();
    await desktop.locator(".screenshot-overlay").waitFor();
    assert.equal(await desktop.getByLabel("差异高亮").isChecked(), true);
    await desktop.getByLabel("叠图对比").uncheck();
    if (process.env.SCREENSHOT_DIR) {
      await shell.screenshot({ path: `${process.env.SCREENSHOT_DIR}/layout-demo-package.png` });
    }

    assert.equal(await shell.locator(".package-chapter:has(.tzgq-chapter-selected)").textContent(), "Overworld Preparations");
    await shell.getByRole("button", { name: "Through the Portal" }).click();
    await shell.locator(".package-chapter:has(.tzgq-chapter-selected)").filter({ hasText: "Through the Portal" }).waitFor();
    await desktop.getByRole("combobox", { name: "预览语言" }).selectOption("zh_CN");
    await shell.locator(".tzgq-campaign").filter({ hasText: "远征" }).waitFor();
    await shell.getByRole("button", { name: "跨过门槛" }).click();
    const detail = shell.locator('[data-ui-control^="tzgq_detail_"]');
    await detail.getByText("完成任一准备路线后进入下界。").waitFor();
    await detail.getByText("任务目标", { exact: true }).waitFor();
    await detail.getByText("0/1", { exact: true }).waitFor();
    await detail.getByRole("button", { name: "返回" }).click();
    await detail.waitFor({ state: "hidden" });
    await desktop.getByRole("button", { name: "详情预览", exact: true }).click();
    await detail.getByText("任务奖励", { exact: true }).waitFor();
    await detail.getByRole("button", { name: "返回" }).click();
    await desktop.getByRole("button", { name: "编辑", exact: true }).click();
    await desktop.locator(".editor-tree").getByRole("button", { name: "加页面" }).click();
    assert.equal(await desktop.locator(".quest-book").getAttribute("data-page-width"), "512");
    assert.equal(await desktop.locator(".quest-book").getAttribute("data-page-height"), "200");
    await desktop.getByText("此页超过起步尺寸，需实机验证。").waitFor();
    await desktop.getByRole("button", { name: "整行生成" }).click();
    const generator = desktop.getByRole("dialog", { name: "整行生成" });
    await generator.getByRole("spinbutton", { name: "数量" }).fill("1");
    await generator.getByRole("button", { name: "生成", exact: true }).click();
    await desktop.locator("[data-quest] svg").click();
    for (let i = 0; i < 8; i++) await desktop.keyboard.press("Tab");
    assert.equal(await desktop.locator("[data-quest]").count(), 9);
    await desktop.keyboard.press("Shift+Tab");
    assert.equal(await desktop.locator("[data-quest]").count(), 10);
    console.log("Responsive canvas, package preview, chapter navigation, shortcuts and download checks passed.");
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
