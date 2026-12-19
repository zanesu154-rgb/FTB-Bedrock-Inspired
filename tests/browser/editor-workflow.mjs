import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const output = process.argv[2] ?? "tests/browser/screenshots";
await mkdir(output, { recursive: true });
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 }, permissions: ["clipboard-read", "clipboard-write"] });
    page.setDefaultTimeout(8000);
    const address = `http://127.0.0.1:${port}${base}`;
    await skipStartupDialogs(page);
    await page.goto(address);
    await page.evaluate(() => document.fonts.ready);
    const canvas = page.locator(".graph-embedded");
    const node = id => canvas.locator(`[data-quest="${id}"] svg`);
    const menu = page.getByRole("menu", { name: "编辑菜单" });
    for (const dismiss of [
      () => page.mouse.click(12, 120),
      () => page.keyboard.press("Escape"),
      () => page.goBack(),
      () => page.mouse.wheel(0, 20),
      () => page.setViewportSize({width:1440,height:949}),
    ]) {
      await node("ready").click({button:"right"});
      await menu.waitFor();
      await page.mouse.move(12,120);
      await dismiss();
      await menu.waitFor({state:"hidden"});
      await page.waitForFunction(() => !history.state?.btbMenu);
    }
    await node("ready").click({ button: "right" });
    await menu.getByRole("menuitem", { name: "复制 ID" }).waitFor();
    await page.screenshot({ path: join(output, "context-menu.png"), animations: "disabled" });
    await menu.getByRole("menuitem", { name: "复制 ID" }).click();
    await page.getByText("已复制任务 ID").waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "ready");
    await page.keyboard.down("Control");
    await page.keyboard.down("Shift");
    await canvas.locator(".canvas-id-label").getByText("ready", { exact: true }).waitFor();
    await page.keyboard.up("Shift");
    await page.keyboard.up("Control");
    assert.equal(await canvas.locator(".canvas-id-label").count(), 0);
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * .75, bounds.y + bounds.height * .3, { button: "right" });
    await menu.getByRole("menuitem", { name: "新建任务" }).waitFor();
    await page.keyboard.press("ArrowRight");
    await menu.getByRole("menuitem", { name: /击杀/ }).waitFor();
    await page.screenshot({ path: join(output, "context-create-menu.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    await page.keyboard.press("Control+f");
    const search = page.getByRole("dialog", { name: "查找任务" });
    const query = search.getByRole("textbox");
    await query.fill("demo");
    const result = search.locator(".quest-search-results button").first();
    await result.waitFor();
    await page.screenshot({ path: join(output, "quest-search.png"), animations: "disabled" });
    const id = await result.locator("code").textContent();
    // jumpToQuest explicitly requests smooth scrolling, overriding CSS.
    // Skip only that animation, leaving the real scroll offsets and bounds intact.
    await page.evaluate(() => {
      const scrollBy = Element.prototype.scrollBy;
      Element.prototype.scrollBy = function (options, ...args) {
        if (this.matches(".package-viewport") && options?.behavior === "smooth") {
          Element.prototype.scrollBy = scrollBy;
          return scrollBy.call(this, { ...options, behavior: "instant" });
        }
        return scrollBy.call(this, options, ...args);
      };
    });
    await query.press("Enter");
    await search.waitFor({ state: "hidden" });
    await node(id).waitFor();
    await page.waitForFunction(questId => {
      const node = document.querySelector(`[data-quest="${CSS.escape(questId)}"]`);
      const viewport = node?.closest(".package-viewport");
      if (!node || !viewport) return false;
      const a = node.getBoundingClientRect();
      const b = viewport.getBoundingClientRect();
      if (viewport.scrollWidth <= viewport.clientWidth && viewport.scrollHeight <= viewport.clientHeight) {
        return a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
      }
      return Math.abs(a.left + a.width / 2 - b.left - viewport.clientWidth / 2) < 3
        && Math.abs(a.top + a.height / 2 - b.top - viewport.clientHeight / 2) < 3;
    }, id, { timeout: 15000 });
    assert.equal(await page.locator(".tree-entry.active").last().getAttribute("title"), "layout_demo");

    const touch = await page.context().newCDPSession(page);
    const target = await node(id).boundingBox();
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart",
      touchPoints: [{ x: target.x + target.width / 2, y: target.y + target.height / 2 }] });
    await menu.getByRole("menuitem", { name: "复制 ID" }).waitFor();
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
