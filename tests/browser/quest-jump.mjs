import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(6000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const node = id => page.locator(`.graph-embedded [data-quest="${id}"]`);
  const tree = id => page.locator(`.tree-entry[title="${id}"]`);
  const zoom = page.locator('select:has(option[value="200"])').first();
  const check = async (id, fit) => {
    await node(id).waitFor();
    await page.waitForFunction(id => document.querySelector(`[data-quest="${id}"]`)?.getAnimations().length, id);
    await node(id).evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
    const bounds = await node(id).evaluate(el => {
      const port = el.closest(".package-viewport");
      const scene = el.closest(".package-scaled");
      const a = el.getBoundingClientRect(), b = port.getBoundingClientRect();
      return {
        inside: a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom,
        margin: scene.style.margin, scroll: [port.scrollLeft, port.scrollTop],
      };
    });
    assert.ok(bounds.inside, JSON.stringify(bounds));
    if (fit) assert.deepEqual(bounds, { inside: true, margin: "", scroll: [0, 0] });
  };
  await node("ready").waitFor();
  for (const mode of ["fit", "100"]) {
    await zoom.selectOption(mode);
    await page.keyboard.press("Control+f");
    const search = page.getByRole("dialog", { name: "查找任务" });
    await search.getByRole("textbox").fill("ready");
    await search.locator(".quest-search-results button").filter({ hasText: "ready" }).first().click();
    await check("ready", mode === "fit");
    await tree("expedition").click();
    await node("nether").locator("svg").first().click();
    const section = page.locator(".inspector-quest summary").filter({ hasText: /^依赖/ });
    if (!await section.evaluate(el => el.parentElement.open)) await section.click();
    await page.locator('.dependency-tag[data-id="supplies"]').getByText("其他章").click();
    await check("supplies", mode === "fit");
    await tree("expedition").click();
    await node("nether").waitFor();
    assert.equal(await page.locator(".package-scaled").evaluate(el => el.style.margin), "");
    await tree("route").click();
  }
} finally {
  await browser.close();
  await server.close();
}
