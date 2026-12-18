import { skipStartupDialogs } from "./helpers/startup.mjs";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"], executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1540, height: 960 } });
    page.setDefaultTimeout(6500);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator(".package-shell").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.getByText("文件", { exact: true }).click();
    await page.getByRole("button", { name: "导入备份" }).click();
    const dialog = page.getByRole("dialog", { name: "导入备份" });
    const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
    const trail = backup.config.campaigns[0];
    Object.assign(trail.chapters[0].pages[0], { width: 560, height: 520 });
    for (const quest of trail.quests) backup.lang.zh_CN[quest.descriptionKey] = "这是需要滚动的描述。".repeat(100);
    await dialog.locator("input[type=file]").setInputFiles({
      name: "scroll.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
    });
    await dialog.getByRole("button", { name: "导入", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    const shell = page.locator(".package-shell");
    const port = shell.locator('[data-ui-control="graph_port"]');
    await port.waitFor();
    // Unlike a fit-height page this uses the nested scrolling_panel graph_port.
    assert.deepEqual(await port.evaluate(el => [
      el.clientWidth, el.clientHeight, el.scrollWidth, el.scrollHeight,
    ]), [510, 278, 560, 520]);

    for (const width of [1540, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const frame = shell.locator("[data-ui-control=graph_port] + .preview-scroll-frame");
      const bar = frame.locator(':scope > [data-axis=y]');
      const thumb = bar.locator(".game-thumb");
      await thumb.waitFor();
      await port.evaluate(e => e.scrollTop = 0);
      const selector = '[data-ui-control="graph_port"] + .preview-scroll-frame > [data-axis=y] .game-thumb';
      await page.waitForFunction(selector => document.querySelector(selector)?.style.top === "8px", selector);
      assert.ok(await port.evaluate(e => e.clientWidth === e.offsetWidth && e.clientHeight === e.offsetHeight && getComputedStyle(e).scrollbarWidth === "none"));
      const top = await thumb.evaluate(el => el.style.top);
      const ratio = await port.evaluate(el => el.clientHeight / el.scrollHeight);
      assert.ok(Math.abs(await thumb.evaluate(el => parseFloat(el.style.height) / (el.parentElement.clientHeight - 16)) - ratio) < 0.01);
      await port.hover();
      await page.mouse.wheel(0, 65);
      await page.waitForFunction(([selector, top]) => document.querySelector(selector).style.top !== top,
        [selector, top]);
      const before = await port.evaluate(e => e.scrollTop);
      assert.ok(before > 0);
      const box = await thumb.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 18, { steps: 4 });
      await page.mouse.up();
      const after = await port.evaluate(e => e.scrollTop);
      assert.ok(after > before);
      await bar.locator("button").first().click();
      assert.equal(await port.evaluate(e => e.scrollTop), after - 15);
    }
    await page.setViewportSize({ width: 1540, height: 960 });
    await port.evaluate(el => el.scrollTo(0, 0));
    const horizontal = shell.locator("[data-ui-control=graph_port] + .preview-scroll-frame [data-axis=x]");
    await horizontal.locator("button").last().click();
    assert.equal(await port.evaluate(el => el.scrollLeft), 15);
    await port.locator("[data-preview-quest]").first().click();
    const description = shell.locator("[data-ui-control=description_scroll]");
    await description.waitFor();
    assert.ok(await description.evaluate(el => el.clientWidth === el.offsetWidth && el.scrollHeight > el.clientHeight));
    const down = shell.locator("[data-ui-control=description_scroll] + .preview-scroll-frame button").last();
    await down.click();
    assert.equal(await description.evaluate(el => el.scrollTop), 15);
  } finally { await browser.close(); }
} finally { await new Promise(resolve => server.httpServer.close(resolve)); }
