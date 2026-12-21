import assert from "node:assert/strict";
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
  assert.equal(await page.locator("[data-journal-flow-shell]").count(), 1);
  const shell = await page.locator("[data-journal-flow-shell]").evaluate(el => {
    const view = el.querySelector("[data-journal-flow-viewport]");
    return { shell: [el.style.width, el.style.height], view: [view.style.width, view.style.height] };
  });
  assert.deepEqual(shell, { shell: ["320px", "210px"], view: ["312px", "184px"] });
  assert.ok(await canvas.locator("[data-page-resize]").count() > 0);
  assert.notEqual(await canvas.locator(".quest-page-boundary").evaluate(el => getComputedStyle(el).stroke), "none");
  assert.ok(await canvas.locator('[data-journal-node="button"] .journal-node-button').count() > 0);
  assert.equal(await page.locator("[data-journal-header] .journal-canvas-title").innerText(), "流程图");
  assert.equal(await page.locator(".journal-canvas-close").count(), 1);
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
  const fields = book.locator('[data-detail-editor="supplies"]');
  await fields.waitFor();
  await fields.locator(".journal-heading-title button").click();
  await fields.locator("input.detail-inline").fill("Journal title");
  await page.keyboard.press("Enter");
  await fields.locator(".journal-heading-title").filter({ hasText: "Journal title" }).waitFor();
  await fields.locator(".journal-description button").click();
  await fields.locator("textarea").fill("Journal description");
  await page.keyboard.press("Control+Enter");
  await fields.locator(".journal-description").filter({ hasText: "Journal description" }).waitFor();
  for (const group of ["conditions", "rewards"]) {
    await fields.locator(`[data-detail-entry^="${group}/"]`).first().click();
    await page.locator(".detail-popover").waitFor();
    await page.keyboard.press("Escape");
  }
  await book.locator(".journal-close").click();
  await canvas.locator("[data-journal-node]").first().waitFor();

  await page.locator(".journal-canvas-close").click();
  await canvas.locator(".node-artwork").first().waitFor();
  assert.equal(await canvas.locator("[data-journal-node]").count(), 0);
} finally {
  await browser.close();
  await server.close();
}
