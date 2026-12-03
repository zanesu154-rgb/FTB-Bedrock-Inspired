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
    await desktop.getByRole("button", { name: "layout_demo", exact: true }).click();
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
    const previewLines = await shell.locator("[data-edge]").evaluateAll((lines) => lines.map((line) => line.getAttribute("points")));
    assert.deepEqual(previewLines, editorLines);
    assert.equal(await shell.locator(".package-node").count(), 23);
    if (process.env.SCREENSHOT_DIR) {
      await shell.screenshot({ path: `${process.env.SCREENSHOT_DIR}/layout-demo-package.png` });
    }

    assert.equal(await shell.locator(".package-chapter[aria-current=true]").textContent(), "Overworld Preparations");
    await shell.getByRole("button", { name: "Through the Portal" }).click();
    await shell.locator(".package-chapter[aria-current=true]").filter({ hasText: "Through the Portal" }).waitFor();
    await desktop.getByRole("combobox", { name: "预览语言" }).selectOption("zh_CN");
    await shell.locator(".package-group").filter({ hasText: "远征" }).waitFor();
    await shell.getByRole("button", { name: "跨过门槛" }).click();
    await shell.getByText("完成任一准备路线后进入下界。").waitFor();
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
