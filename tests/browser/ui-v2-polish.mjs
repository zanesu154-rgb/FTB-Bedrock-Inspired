import { checkIconCells } from "./helpers/icon-cell.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const dir = "tests/browser/screenshots";
await mkdir(dir, { recursive: true });

const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
async function check(phone) {
  const page = await browser.newPage({ locale: "zh-CN", isMobile: phone, hasTouch: phone,
    viewport: phone ? { width: 390, height: 844 } : { width: 1520, height: 960 } });
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  await page.route("**/editor-art/index.json", route => route.fulfill({ json: {blocks:[], items:[]} }));
  await page.goto(url);
  const press = el => phone ? el.tap() : el.click();
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready;
    for (let i=0; i<8; i++) await new Promise(requestAnimationFrame);
  });
  await press(page.locator('[data-quest="supplies"] svg').first());
  const frame = page.locator(".quest-overview");
  await frame.waitFor();
  const scene = page.locator(".package-scaled").first();
  await checkIconCells(page, frame.locator(".inspector-heading img, .resource-art"));
  if (!phone) await checkIconCells(page, page.locator(".tree-icon"));
  const badge = page.locator(".entry-toolbar-icons small").first();
  await badge.waitFor();
  assert.ok(await badge.evaluate(el => {
    const s = getComputedStyle(el);
    return s.color === "rgb(255, 255, 255)" && s.backgroundColor === "rgba(0, 0, 0, 0)" && s.textShadow !== "none";
  }));
  assert.ok(await page.locator(".entry-toolbar-add img").first().evaluate(el =>
    el.src.endsWith("/skin/ui/detail_plus.png") && el.naturalWidth > 0 && getComputedStyle(el.parentElement).borderStyle === "none"));
  assert.ok(await page.locator(".entry-toolbar .resource-art").first().evaluate(el => getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)"));
  for (const reducedMotion of ["reduce","no-preference"]) {
    await page.emulateMedia({reducedMotion});
    const duration = reducedMotion === "reduce" ? "0s" : "0.15s";
    assert.deepEqual(await page.locator(".quest-sections [role=switch]").first().evaluate(el =>
      [getComputedStyle(el).transitionDuration, getComputedStyle(el,"::before").transitionDuration]), [duration, duration]);
  }
  await settle();
  const position = await frame.boundingBox();
  assert.ok(await page.locator(".quest-sections").evaluate(el => { el.scrollTop = 175; return el.scrollTop > 0; }));
  assert.deepEqual(await frame.boundingBox(),position);
  if (!phone) {
    assert.ok(await page.locator(".wordmark img").evaluate(el => el.src.endsWith("/favicon.svg") && el.naturalWidth && getComputedStyle(el).imageRendering === "pixelated"));
    const before = await scene.boundingBox();
    await press(page.locator(".proof-tools summary"));
    await page.locator(".simulation-controls").waitFor();
    await settle();
    const panel = await page.locator(".simulation-controls").boundingBox();
    const after = await scene.boundingBox();
    assert.ok(Math.abs(after.y - Math.max(before.y, panel.y + panel.height)) < 1.5, JSON.stringify({before,panel,after}));
    assert.equal(after.width, before.width);
  }
  for (const colorScheme of phone ? ["light"] : ["light","dark"]) {
    await page.emulateMedia({colorScheme});
    await page.waitForFunction(mode => document.documentElement.dataset.theme === mode, colorScheme);
    await settle();
    await page.screenshot({path: dir + "/polish-" + (phone ? "phone" : "desktop") + "-" + colorScheme + ".png", animations:"disabled"});
  }
  if (!phone) {
    for (const [width,height,zoom] of [[2000,720,"fit"],[1280,720,"200"],[1280,720,"fit"]]) {
      await page.setViewportSize({width,height});
      await page.locator(".canvas-zoom").selectOption(zoom);
      await settle();
      const columns = await page.locator(".workspace").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").map(parseFloat));
      assert.ok(columns[0]>=268 && columns[0]<=360 && columns[2]>=360 && columns[2]<=480, JSON.stringify(columns));
      if (width===2000) assert.deepEqual([columns[0],columns[2]], [360,480]);
      if (zoom==="200") assert.deepEqual([columns[0],columns[2]], [268,360]);
      const bar = await page.locator(".canvas-actionbar").boundingBox();
      const canvas = await page.locator(".canvas-content").boundingBox();
      assert.ok(bar.y + bar.height <= height + 1 && canvas.y + canvas.height <= bar.y + 1);
      const panel = await page.locator(".simulation-controls").boundingBox();
      assert.ok((await scene.boundingBox()).y >= panel.y + panel.height - 1);
    }
    await page.locator('[data-quest="ready"] svg').first().click();
    const nodes = page.locator(".graph-embedded [data-quest]");
    const count = await nodes.count();
    await page.locator(".canvas-actionbar button").first().click();
    await page.waitForFunction(n => document.querySelectorAll(".graph-embedded [data-quest]").length === n+1, count);
    await page.goto(url + "community/");
    await page.locator(".brand img").waitFor();
    assert.ok(await page.locator(".brand img").evaluate(el => el.src.endsWith("/favicon.svg") && el.naturalWidth && getComputedStyle(el).imageRendering === "pixelated"));
  }
  await page.close();
}
try {
  await check(false);
  await check(true);
} finally { await browser.close(); await server.close(); }
