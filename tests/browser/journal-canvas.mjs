import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1600, height: 980 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(15000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const button = name => page.getByRole("button", { name, exact: true });
  const canvas = page.locator(".graph-embedded");
  await canvas.locator('[data-quest="ready"]').waitFor();
  const geometry = () => canvas.locator("[data-quest], [data-edge]").evaluateAll(nodes =>
    nodes.map(el => [el.dataset.quest ?? el.dataset.edge, el.getAttribute("transform") ?? el.getAttribute("points")]));
  const before = await geometry();
  await button("外观").click();
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
  await canvas.locator("[data-journal-node]").first().waitFor();
  assert.equal(await canvas.locator(".journal-canvas-bg").count(), 1);
  const pageBox = await canvas.locator(".journal-canvas-bg").evaluate(bg => {
    const page = bg.ownerSVGElement.querySelector(".quest-page-boundary");
    return {
      bg: [bg.getAttribute("x"), bg.getAttribute("y"), bg.getAttribute("width"), bg.getAttribute("height")],
      page: [page.getAttribute("x"), page.getAttribute("y"), page.getAttribute("width"), page.getAttribute("height")],
      stroke: getComputedStyle(page).stroke,
    };
  });
  assert.deepEqual(pageBox.bg.slice(2), ["320", "210"]);
  assert.equal(pageBox.stroke, "none");
  assert.equal(await canvas.locator("[data-journal-inner-mask]").count(), 1);
  assert.equal(await canvas.locator("[data-page-resize]").count(), 0);
  assert.ok(await canvas.locator('[data-journal-node="button"] .journal-node-button').count() > 0);
  assert.equal(await canvas.locator("[data-journal-header] .journal-canvas-title").innerText(), "流程图");
  assert.equal(await canvas.locator(".journal-canvas-close").count(), 1);
  assert.equal(await canvas.locator("[data-journal-badge]").count(), 0);
  assert.equal(await canvas.locator('[data-journal-node="done"]').count(), 0);
  assert.ok(await canvas.locator('[data-journal-line="journal_line_px"]').count() > 0);
  assert.ok(await canvas.locator("[data-journal-line^='journal_arrow_']").count() > 0);
  const journalGeometry = await geometry();
  assert.deepEqual(journalGeometry.map(row => row[0]), before.map(row => row[0]));
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("adrift");
  await canvas.locator(".node-artwork").first().waitFor();
  assert.equal(await canvas.locator("[data-journal-node]").count(), 0);
  assert.deepEqual(await geometry(), before);
  await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
  await canvas.locator('[data-quest="supplies"]').dblclick();
  const book = page.locator(".package-viewport:not([inert]) .journal-book");
  await book.waitFor();
  await book.locator('[data-journal-quest="supplies"][aria-pressed="true"]').waitFor();
  await book.locator('[data-journal-detail="supplies"]').waitFor();
  await mkdir("/opt/cursor/artifacts", { recursive: true });
  await button("编辑").click();
  await canvas.locator("[data-journal-node]").first().waitFor();
  await canvas.screenshot({ path: "/opt/cursor/artifacts/journal-canvas.png" });
  await canvas.locator(".journal-canvas-close").click();
  await canvas.locator(".node-artwork").first().waitFor();
  assert.equal(await canvas.locator("[data-journal-node]").count(), 0);
} finally {
  await browser.close();
  await server.close();
}
