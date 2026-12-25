import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const url = `http://127.0.0.1:${port}${base}`;
    const mobile = await browser.newPage({ locale: "zh-CN", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    mobile.setDefaultTimeout(8000);
    mobile.on("pageerror", (error) => console.error(error));
    await skipStartupDialogs(mobile);
    await mobile.goto(url);
    const book = mobile.locator(".package-shell");
    await book.waitFor();
    for (const width of [360, 390, 430]) {
      await mobile.setViewportSize({ width, height: 844 });
      await mobile.waitForFunction(() => {
        const frame = document.querySelector(".package-shell");
        const { width, height } = frame.getBoundingClientRect();
        return width > 0 && height > 0 && width <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
      });
    }
    await mobile.setViewportSize({ width: 390, height: 844 });
    const node = mobile.locator('[data-quest="ready"]');
    await mobile.waitForFunction(() => {
      const task = document.querySelector('[data-quest="ready"]')?.getBoundingClientRect();
      const frame = document.querySelector(".package-shell")?.getBoundingClientRect();
      return task && frame && task.width > 0 && task.y >= frame.y && task.bottom <= frame.bottom;
    });
    const worldPosition = await node.getAttribute("transform");

    // Portrait: selecting a node switches from overview to properties.
    assert(await mobile.locator("#tree-panel .pack-col").isVisible());
    assert(await mobile.locator("#details-panel .prop-col").isHidden());
    await node.locator("svg").tap();
    await mobile.locator("#details-panel").waitFor();
    assert(await mobile.locator("#details-panel .prop-col").isVisible());
    await mobile.locator("#details-panel .inspector-quest").waitFor();

    await mobile.locator(".main-menu > summary").tap();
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
    const beforePinch = await book.boundingBox();
    // Selection adornments change the group bounds independently of graph zoom.
    const artwork = node.locator("svg").first();
    const nodeWidth = (await artwork.boundingBox()).width;
    await gesture.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(12, 0) });
    await gesture.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(26, 0) });
    await gesture.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    // The zoom is drawn a frame or more after the touch ends.
    const settled = async check => {
      const end = Date.now() + 5000;
      let width;
      do {
        width = (await artwork.boundingBox())?.width;
        if (width !== undefined && check(width)) return;
        await mobile.waitForTimeout(50);
      } while (Date.now() < end);
      assert.fail(`Node width ${width}, was ${nodeWidth}`);
    };
    await settled(width => width > nodeWidth);
    assert.deepEqual(await book.boundingBox(), beforePinch);
    assert.equal(await node.getAttribute("transform"), worldPosition);
    await mobile.getByTitle("恢复到 100%").tap();
    await settled(width => Math.abs(width - nodeWidth) <= 1);
    assert.deepEqual(await book.boundingBox(), beforePinch);

    const openExport = () => mobile.locator(".export-icon").tap();
    await openExport();
    const dialog = mobile.getByRole("dialog", { name: "导出 .mcaddon" });
    await dialog.waitFor();
    assert(await dialog.evaluate((element) => element.parentNode === document.body && document.body.style.overflow === "hidden"));
    await mobile.touchscreen.tap(5, 5);
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await mobile.evaluate(() => document.body.style.overflow), "");

    const openBookItem = async () => {
      await mobile.locator(".main-menu > summary").tap();
      await mobile.locator(".main-menu [data-book-item-open]").tap();
    };
    const panel = mobile.getByRole("dialog", { name: "任务书道具" });
    const starterBook = panel.getByLabel("开局赠送任务书");
    await openBookItem();
    await starterBook.uncheck();
    await panel.locator(".modal-action").tap();
    await openBookItem();
    assert.equal(await starterBook.isChecked(), false);
    await starterBook.check();
    // Force the manual retry path so the busy-state assertions exercise an actual build.
    await mobile.route("**/template/manifest.json", route => route.abort(), { times: 1 });
    await panel.locator(".modal-action").tap();
    await openExport();
    assert.equal(await dialog.getByLabel("开局赠送任务书").count(), 0);
    await dialog.locator(".modal-body").evaluate((body) => {
      const content = document.createElement("div");
      content.style.height = "1200px";
      body.append(content);
    });
    assert(await dialog.locator(".modal-body").evaluate((body) => body.scrollHeight > body.clientHeight));
    const confirmation = dialog.getByText("确认带警告导出", { exact: false });
    if (await confirmation.count()) await confirmation.locator("input").check();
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
    assert.equal(downloaded.suggestedFilename(), "实机对照样本.mcaddon");
    const pack = await JSZip.loadAsync(await readFile(await downloaded.path()));
    assert(pack.file("Quests_BP/manifest.json") && pack.file("Quests_RP/manifest.json"));
    await dialog.getByText(/chest_screen.json 共 .*详情/).waitFor();
    await mobile.touchscreen.tap(5, 5);
    await dialog.waitFor({ state: "hidden" });

    const desktop = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
    await skipStartupDialogs(desktop);
    await desktop.goto(url);
    await desktop.locator(".main-menu > summary").click();
    assert.match(await desktop.locator("body").evaluate(el => getComputedStyle(el).fontFamily), /^Inter/);
    await desktop.getByRole("combobox", { name: "界面字体" }).selectOption("pixel");
    await desktop.locator(".main-menu > summary").click();
    assert(await desktop.evaluate(async () => {
      const faces = await document.fonts.load('16px "Unifont"', "任务书");
      return faces.length === 1 && getComputedStyle(document.body).fontFamily.startsWith(`"mac's Minecraft", Unifont`);
    }));
    await desktop.getByRole("button", { name: "网站语言" }).click();
    await desktop.locator(".language-menu [lang=en-US]").click();
    await desktop.getByRole("button", { name: "Player view", exact: true }).waitFor();
    assert.equal(await desktop.title(), "BTB Quest Editor");
    await desktop.getByRole("button", { name: "Site language" }).click();
    await desktop.locator(".language-menu [lang=zh-CN]").click();
    await desktop.getByRole("combobox", { name: "预览语言" }).selectOption("en_US");
    await desktop.locator(".package-shell").waitFor();
    assert(await desktop.locator(".pack-col").isVisible());
    assert(await desktop.locator(".prop-col").isVisible());
    assert.equal(await desktop.locator(".mobile-panel-tabs").isVisible(), false);
    assert.equal(await desktop.locator('[data-quest="ready"]').getAttribute("transform"), worldPosition);
    // The sizes below are those of a desktop book. fullscreen-book.mjs covers the default one.
    const useDesktopBook = async () => {
      await desktop.locator("#details-panel .prop-tabs button").last().click();
      await desktop.locator("label").filter({ hasText: "目标设备" }).locator("select").selectOption("desktop");
      await desktop.locator("#details-panel .prop-tabs button").first().click();
    };
    await useDesktopBook();
    const assertPageRatio = (w, h) => desktop.waitForFunction(({ w, h }) => {
      const layer = document.querySelector("[data-ui-control=page_layer]");
      if (layer?.offsetWidth !== w || layer?.offsetHeight !== h) return false;
      const page = layer.closest(".tzgq-canvas").querySelector(".quest-page-boundary").getBoundingClientRect();
      const bounds = layer.getBoundingClientRect();
      return Math.abs(page.height - page.width * h / w) <= 1 &&
        Math.abs(bounds.width - page.width) <= 1 && Math.abs(bounds.height - page.height) <= 1;
    }, { w, h });
    await assertPageRatio(158, 120);
    const readyFrame = await desktop.locator('[data-quest="ready"] .node-frame').getAttribute("href");
    assert.match(readyFrame, /background_uncomplete_circle\.png$/);
    const readyArtwork = desktop.locator('[data-quest="ready"] .node-frame');
    await desktop.locator('[data-quest="ready"] svg').click();
    await desktop.locator(".inspector-quest summary", { hasText: "外观" }).click();
    const sizeField = desktop.getByRole("spinbutton", { name: "底框大小" });
    await sizeField.fill("40");
    await sizeField.blur();
    await desktop.locator('[data-quest="ready"][transform*="1.176"]').waitFor();
    const editingWidth = (await readyArtwork.boundingBox()).width;
    await desktop.getByRole("button", { name: "玩家视角" }).click();
    const readyButton = desktop.locator(".package-shell").getByRole("button", { name: "Set Out", exact: true });
    assert.equal(await readyButton.evaluate((button) => button.parentElement.querySelector(".tzgq-frame").dataset.texture),
      "textures/tzgq/start_frame_circle_active");
    assert(Math.abs((await readyButton.boundingBox()).width - editingWidth) <= 2);
    await desktop.getByRole("button", { name: "编辑", exact: true }).click();
    await desktop.locator('[data-quest="ready"] svg').click();
    const appearance = desktop.locator(".inspector-quest details", { has: desktop.getByText("外观", { exact: true }) });
    if ((await appearance.getAttribute("open")) === null) await appearance.locator("summary").click();
    await sizeField.fill("34");
    await sizeField.blur();
    const connection = desktop.locator('[data-edge="ready:supplies"]');
    await connection.dispatchEvent("pointerdown", { button: 0 });
    const routeMode = desktop.getByRole("combobox", { name: "路径类型" });
    assert.equal(await routeMode.inputValue(), "tree");
    const orthogonal = await connection.getAttribute("points");
    await routeMode.selectOption("diagonal");
    assert.notEqual(await connection.getAttribute("points"), orthogonal);
    await routeMode.selectOption("orthogonal");

    await desktop.getByRole("button", { name: "layout_demo", exact: true }).click();
    await assertPageRatio(512, 200);
    await desktop.setViewportSize({ width: 1280, height: 760 });
    await assertPageRatio(512, 200);
    await desktop.locator(".prop summary", { hasText: "技术" }).click();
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
    const editorLines = await desktop.locator(".quest-map-svg [data-edge]").evaluateAll((lines) => lines.map((line) => line.getAttribute("points")));
    assert.equal(editorLines.length, 20);
    if (process.env.SCREENSHOT_DIR) {
      await desktop.locator(".package-shell").screenshot({ path: `${process.env.SCREENSHOT_DIR}/layout-demo-editor.png` });
    }
    await desktop.getByRole("button", { name: "玩家视角" }).click();
    const shell = desktop.locator(".package-shell");
    await shell.waitFor();
    const previewEdges = shell.locator('[data-ui-control^="edge_"][data-texture^="textures/tzgq/edge_"]');
    await previewEdges.first().waitFor();
    await shell.getByRole("button", { name: "Campaigns", exact: true }).waitFor();
    assert.equal(await previewEdges.count(), editorLines.length);
    await desktop.getByLabel("模拟进度").selectOption("claimable");
    await desktop.getByLabel("模拟进度").selectOption("derived");
    const firstEdge = await previewEdges.first().evaluate(async (node) => ({
      name: node.dataset.texture,
      bytes: Array.from(new Uint8Array(await fetch(node.querySelector("image").getAttribute("href")).then((result) => result.arrayBuffer()))),
    }));
    assert.deepEqual(new Uint8Array(firstEdge.bytes), await pack.file(`Quests_RP/${firstEdge.name}.png`).async("uint8array"));
    const textureUrl = () => previewEdges.first().locator("image").getAttribute("href");
    const cachedTexture = await textureUrl();
    await desktop.getByRole("button", { name: "编辑", exact: true }).click();
    await desktop.getByRole("button", { name: "玩家视角" }).click();
    assert.equal(await textureUrl(), cachedTexture);

    await desktop.getByRole("button", { name: "编辑", exact: true }).click();
    await firstDemo.locator("svg").click();
    const appearanceSection = desktop.locator(".inspector-quest details", { has: desktop.getByText("外观", { exact: true }) });
    if ((await appearanceSection.getAttribute("open")) === null) await appearanceSection.locator("summary").click();
    await appearanceSection.locator('input[data-issue-field="icon"]').focus();
    await desktop.getByRole("button", { name: "玩家视角" }).click();
    assert.equal(await textureUrl(), cachedTexture);
    await desktop.getByRole("button", { name: "编辑", exact: true }).click();
    await desktop.getByRole("button", { name: "layout_demo", exact: true }).click();
    if (!(await heightField.isVisible())) await desktop.locator(".prop summary", { hasText: "技术" }).click();
    const pageHeight = () => desktop.evaluate(() => document.querySelector(".package-shell [data-ui-control=page_layer]")?.offsetHeight);
    const cachedHeight = await pageHeight();
    await heightField.fill("220");
    await heightField.blur();
    await desktop.getByRole("button", { name: "玩家视角" }).click();
    // Texture URLs are content-addressed data URLs, so a resized page is detected by the rebuilt layout.
    await desktop.waitForFunction((height) => {
      const layer = document.querySelector(".package-shell [data-ui-control=page_layer]");
      return layer && layer.offsetHeight !== height;
    }, cachedHeight);
    await desktop.getByRole("button", { name: "编辑", exact: true }).click();
    await desktop.getByRole("button", { name: "layout_demo", exact: true }).click();
    if (!(await heightField.isVisible())) await desktop.locator(".prop summary", { hasText: "技术" }).click();
    await heightField.fill("200");
    await heightField.blur();
    await desktop.getByRole("button", { name: "玩家视角" }).click();
    await previewEdges.first().waitFor();
    await desktop.getByText("校对工具", { exact: true }).click();
    await desktop.getByLabel("显示控件边界").check();
    assert.equal(await shell.locator(".tzgq-canvas").evaluate((item) => getComputedStyle(item).outlineStyle), "solid");
    assert.equal(await shell.locator(".preview-safe-area").count(), 0);
    assert.equal(await shell.getAttribute("data-package-scale"), "3");
    const assertCanvasFillsBook = async (pageWidth, pageHeight) => {
      // Page navigation can replace the preview between locator calls. Measure a single live frame.
      const geometry = await desktop.waitForFunction(([w, h]) => {
        const layer = document.querySelector(".package-shell [data-ui-control=page_layer]");
        if (layer?.offsetWidth !== w || layer.offsetHeight !== h) return false;
        const canvas = layer.closest(".tzgq-canvas");
        const shade = canvas.parentElement.querySelector("[data-ui-control=canvas_shade]");
        const footer = canvas.parentElement.querySelector("[data-ui-control=footer]");
        return {
          page: [layer.offsetWidth, layer.offsetHeight],
          canvas: [canvas.offsetWidth, canvas.offsetHeight],
          inset: [canvas.offsetLeft - shade.offsetLeft, canvas.offsetTop - shade.offsetTop,
            shade.offsetWidth - canvas.offsetWidth, shade.offsetHeight - canvas.offsetHeight],
          footer: [footer.offsetLeft - canvas.offsetLeft, footer.offsetTop - canvas.offsetTop - canvas.offsetHeight],
        };
      }, [pageWidth, pageHeight]);
      assert.deepEqual(await geometry.jsonValue(), {
        page: [pageWidth, pageHeight], canvas: [510, 278], inset: [1, 1, 2, 2], footer: [-1, 1],
      });
    };
    await assertCanvasFillsBook(512, 200);
    await desktop.getByRole("button", { name: "route", exact: true }).click();
    await assertCanvasFillsBook(158, 120);
    assert.equal(await shell.getAttribute("data-package-scale"), "3");
    await desktop.getByRole("button", { name: "layout_demo", exact: true }).click();
    await desktop.getByLabel("GUI 缩放").selectOption("4");
    assert.match(await desktop.locator(".simulation-controls output").textContent(), /放不下/);
    await desktop.getByLabel("GUI 缩放").selectOption("auto");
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
    await shell.getByRole("button", { name: "切换系列", exact: true }).waitFor();
    const chapterNames = shell.locator(".package-chapter span");
    assert(await chapterNames.evaluateAll((items) => items.every((item) => item.scrollWidth <= item.clientWidth)));
    const sidebar = shell.locator(".tzgq-sidebar");
    assert.equal(await sidebar.getAttribute("data-texture"), "textures/tzgq/start_sidebar");
    assert.equal(await shell.locator(".tzgq-canvas").evaluate((item) => getComputedStyle(item).overflow), "auto");
    assert.equal(await shell.locator("[data-ui-control=tzgq_canvas_tiles]").count(), 0);
    assert.ok(await shell.locator(".package-node").first().evaluate((item) => item.closest(".preview-scroll-extent")));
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
    // Reload after IndexedDB has committed the setting, rather than after the UI's optimistic update.
    await desktop.waitForFunction(() => new Promise(resolve => {
      const open = indexedDB.open("tzgq");
      open.onerror = () => resolve(false);
      open.onsuccess = () => {
        const connection = open.result;
        const tx = connection.transaction("comparisons", "readonly");
        const request = tx.objectStore("comparisons").getAll();
        tx.oncomplete = () => {
          connection.close();
          resolve(request.result.some(row => row.difference === true && row.screenshot));
        };
      };
    }));
    await desktop.reload();
    await desktop.locator(".screenshot-overlay").waitFor();
    assert.equal(await desktop.getByLabel("差异高亮").isChecked(), true);
    await desktop.getByLabel("叠图对比").uncheck();
    if (process.env.SCREENSHOT_DIR) {
      await shell.screenshot({ path: `${process.env.SCREENSHOT_DIR}/layout-demo-package.png` });
    }

    const selectedChapter = shell.locator(".package-chapter:has([data-ui-control=current])");
    await selectedChapter.getByRole("button", { name: "Overworld Preparations", exact: true }).waitFor();
    await shell.getByRole("button", { name: "Through the Portal" }).click();
    await selectedChapter.getByRole("button", { name: "Through the Portal", exact: true }).waitFor();
    await desktop.getByRole("combobox", { name: "预览语言" }).selectOption("zh_CN");
    await shell.locator(".tzgq-campaign").filter({ hasText: "远征" }).waitFor();
    await shell.getByRole("button", { name: "跨过门槛" }).click();
    const detail = shell.locator('[data-ui-control^="tzgq_detail_"]');
    await detail.getByText("完成任一准备路线后进入下界。").waitFor();
    await detail.getByText("任务目标", { exact: true }).waitFor();
    const count = detail.getByText("0/1", { exact: true });
    const condition = detail.locator('[data-ui-control="condition_target_0"]').getByRole("button");
    await condition.hover();
    await count.waitFor();
    const lineBounds = await condition.locator(".preview-tooltip > div").evaluateAll(rows =>
      rows.map(row => ({ top: row.getBoundingClientRect().top, bottom: row.getBoundingClientRect().bottom })));
    assert(lineBounds.length >= 2 && lineBounds.every((row, index) => index === 0 || row.top >= lineBounds[index - 1].bottom - 0.1));
    const tooltip = condition.locator(".json-ui-button-hover");
    assert.equal(await tooltip.evaluate(element => getComputedStyle(element).opacity), "1");
    assert.equal(await tooltip.locator('[data-texture="textures/ui/purpleBorder"]').count(), 1);
    await detail.getByRole("button", { name: "返回" }).click();
    await detail.waitFor({ state: "hidden" });
    await desktop.getByRole("button", { name: "详情预览", exact: true }).click();
    await detail.getByText("任务奖励", { exact: true }).waitFor();
    await detail.getByRole("button", { name: "返回" }).click();
    await shell.getByRole("button", { name: "下界荒地", exact: true }).click();
    const reward = detail.locator('[data-ui-control="reward_target_0"]').getByRole("button");
    await reward.hover();
    assert.equal(await reward.locator(".json-ui-button-hover").evaluate(element => getComputedStyle(element).opacity), "1");
    await reward.getByText(/经验/).waitFor();
    await detail.locator('img[src*="experience_bottle.png"]').waitFor();
    const rewardIcon = await reward.boundingBox();
    const rewardTooltip = await reward.locator('[data-ui-control="reward-tooltip"]').boundingBox();
    // Exported tooltipBounds places this tooltip two GUI units to the right and eight up.
    const scale = rewardIcon.width / 20;
    assert(Math.abs(rewardTooltip.x - rewardIcon.x - rewardIcon.width - 2 * scale) <= 1);
    assert(Math.abs(rewardTooltip.y - rewardIcon.y + 8 * scale) <= 1);
    await detail.getByRole("button", { name: "返回" }).click();
    await shell.getByRole("button", { name: "关闭", exact: true }).click();
    await desktop.getByRole("button", { name: "重新打开任务书" }).waitFor();
    assert.equal(await desktop.getByRole("button", { name: "玩家视角" }).getAttribute("aria-pressed"), "true");
    await desktop.getByRole("button", { name: "重新打开任务书" }).click();
    await shell.locator(".package-node").first().waitFor();
    await desktop.getByRole("button", { name: "编辑", exact: true }).click();
    await desktop.locator(".editor-tree").getByRole("button", { name: "+ 新页面" }).click();
    await assertPageRatio(480, 270);
    await desktop.getByText("还没有任务，双击画布添加").waitFor();
    assert.equal(await desktop.getByText("此页超过起步尺寸，需实机验证。").count(), 0);
    await desktop.getByRole("button", { name: "生成整行" }).click();
    const generator = desktop.getByRole("dialog", { name: "生成整行" });
    await generator.getByRole("spinbutton", { name: "数量" }).fill("1");
    await generator.getByRole("button", { name: "生成", exact: true }).click();
    await desktop.locator("[data-quest] svg").click();
    for (let i = 0; i < 8; i++) await desktop.keyboard.press("Tab");
    assert.equal(await desktop.locator("[data-quest]").count(), 9);
    await desktop.keyboard.press("Shift+Tab");
    assert.equal(await desktop.locator("[data-quest]").count(), 10);
    const status = desktop.locator(".save-status");
    await status.filter({ hasText: "已保存到本浏览器" }).waitFor();
    await desktop.locator(".issue-count").click();
    assert.equal(await desktop.locator(".issue-count").innerText(), "2 条警告");
    assert.equal(await desktop.locator(".prop").getByText(/章节名在游戏侧栏里放不下/).count(), 2);

    await desktop.getByRole("button", { name: "语言", exact: true }).click();
    await desktop.getByLabel("预览语言").selectOption("en_US");
    await desktop.locator(".prop").getByText("预览语言 · English").waitFor();
    await desktop.getByLabel("预览语言").selectOption("zh_CN");
    assert.equal(await desktop.getByLabel("预览语言").inputValue(), "zh_CN");
    await desktop.getByRole("button", { name: "简易", exact: true }).click();
    await desktop.reload();
    assert.equal(await desktop.getByRole("button", { name: "简易", exact: true }).getAttribute("aria-pressed"), "true");

    await desktop.locator(".main-menu > summary").click();
    await desktop.getByRole("button", { name: "新建", exact: true }).click();
    const create = desktop.getByRole("dialog", { name: "新建项目" });
    await create.getByLabel("项目名").fill("空白测试");
    await create.getByRole("button", { name: "新建", exact: true }).click();
    await desktop.getByText("还没有任务，双击画布添加").waitFor();
    await useDesktopBook();
    // A page added now has the size of the desktop canvas.
    await desktop.locator(".editor-tree").getByRole("button", { name: "+ 新页面" }).click();
    await desktop.locator('.quest-page-boundary[width="480"]').waitFor({ state: "attached" });
    await desktop.locator(".graph-embedded").dblclick();
    assert.equal(await desktop.locator("[data-quest]").count(), 1);
    assert.equal(await desktop.locator(".inspector-quest").getByLabel("ID", { exact: true }).count(), 0);
    await desktop.getByRole("button", { name: "高级", exact: true }).click();
    await desktop.locator(".inspector-quest summary", { hasText: "技术" }).click();
    await desktop.locator(".inspector-quest").getByLabel("ID", { exact: true }).waitFor();
    const graph = desktop.locator(".graph-embedded");
    const first = graph.locator("[data-quest]").first();
    const logical = (x, y) => graph.locator(".quest-map-svg").evaluate((svg, [x, y]) =>
      new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()).toJSON(), [x, y]);
    const addAt = await logical(380, 135);
    await desktop.mouse.dblclick(addAt.x, addAt.y);
    assert.equal(await graph.locator("[data-quest]").count(), 2);
    const origin = await logical(239, 134);
    const destination = await logical(223, 135);
    await desktop.mouse.move(origin.x, origin.y);
    await desktop.mouse.down();
    await desktop.mouse.move(destination.x, destination.y, { steps: 5 });
    await desktop.mouse.up();
    const [, x, y] = (await first.getAttribute("transform")).match(/translate\(([-\d]+) ([-\d]+)\)/);
    assert.ok(Math.abs(Number(x) - 207) <= 1 && Math.abs(Number(y) - 118) <= 1);
    const handleBounds = await first.locator("[data-port]").boundingBox();
    await desktop.mouse.move(handleBounds.x + handleBounds.width / 2, handleBounds.y + handleBounds.height / 2);
    await desktop.mouse.down();
    await desktop.mouse.move(addAt.x, addAt.y, { steps: 5 });
    await desktop.mouse.up();
    assert.equal(await graph.locator("[data-edge]").count(), 1);
    const areaStart = await logical(190, 100);
    const areaEnd = await logical(415, 165);
    await desktop.mouse.move(areaStart.x, areaStart.y);
    await desktop.mouse.down();
    await desktop.mouse.move(areaEnd.x, areaEnd.y, { steps: 5 });
    await desktop.mouse.up();
    await desktop.getByText("已选中 2 个节点").waitFor();
    await desktop.locator(".main-menu > summary").click();
    await desktop.getByRole("button", { name: "从示例模板开始" }).click();
    const sample = desktop.getByRole("dialog", { name: "新建项目" });
    await sample.getByRole("button", { name: "新建", exact: true }).click();
    const readyNode = graph.locator('[data-quest="ready"]');
    await readyNode.waitFor();
    await useDesktopBook();
    const original = await readyNode.boundingBox();
    const originalPosition = await readyNode.getAttribute("transform");
    const full = await graph.boundingBox();
    await desktop.mouse.move(original.x + original.width / 2, original.y + original.height / 2);
    await desktop.mouse.down();
    await desktop.mouse.move(full.x + full.width * .12, original.y + original.height / 2, { steps: 5 });
    assert((await graph.locator("[data-edge-sprite]").evaluateAll(images =>
      images.some(image => Number(image.getAttribute("x")) < -50))));
    await graph.dispatchEvent("pointercancel");
    await desktop.mouse.up();
    assert.equal(await readyNode.getAttribute("transform"), originalPosition);
    await desktop.mouse.dblclick(full.x + full.width * .12, full.y + full.height * .24);
    assert.equal(await graph.locator("[data-quest]").count(), 4);
    // Growing a centred page to 510 × 278 shifts all existing nodes by half the size delta.
    const [x0, y0] = originalPosition.match(/-?\d+/g).map(Number);
    assert.equal(await readyNode.getAttribute("transform"), `translate(${x0 + (510 - 158) / 2} ${y0 + (278 - 120) / 2}) scale(1)`);
    await assertPageRatio(510, 278);
    const mainPack = new JSZip();
    mainPack.file("test_BP/items/token.json", JSON.stringify({ "minecraft:item": {
      description: { identifier: "demo:token", menu_category: { category: "items" } },
      components: { "minecraft:display_name": { value: "item.demo:token" } },
    } }));
    mainPack.file("test_RP/texts/en_US.lang", "item.demo:token=Trial Token");
    mainPack.file("test_RP/texts/zh_CN.lang", "item.demo:token=试炼令");
    await desktop.locator(".main-menu > summary").click();
    await desktop.getByLabel("导入主包", { exact: true }).setInputFiles({
      name: "main.mcaddon", mimeType: "application/zip", buffer: await mainPack.generateAsync({ type: "nodebuffer" }),
    });
    await desktop.getByText("已识别 1 项物品或方块", { exact: true }).waitFor();
    await desktop.locator(".main-menu > summary").click();
    await readyNode.locator("svg").click();
    await desktop.locator(".inspector-quest summary", { hasText: "奖励" }).click();
    const rewardCard = desktop.locator('.inspector-quest [data-entry-key^="rewards/"]').first();
    const rewardPicker = rewardCard.locator(".resource-trigger");
    await rewardPicker.click();
    const resourceDialog = desktop.getByRole("dialog", { name: /选择资源/ });
    await resourceDialog.getByRole("textbox", { name: "搜索中文名、英文名或 ID" }).fill("Trial Token");
    await resourceDialog.getByRole("button", { name: /demo:token/ }).click();
    await resourceDialog.getByRole("button", { name: "确认" }).click();
    assert.match(await rewardPicker.textContent(), /Trial Token|试炼令/);
    await desktop.locator(".save-status").filter({ hasText: "已保存到本浏览器" }).waitFor();
    await desktop.reload();
    await readyNode.locator("svg").click();
    await desktop.locator(".inspector-quest summary", { hasText: "奖励" }).click();
    assert.match(await rewardPicker.textContent(), /Trial Token|试炼令/);
    console.log("Responsive canvas, package preview, chapter navigation, shortcuts and download checks passed.");
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
