import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(6000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const file = page.locator(".file-menu");
  const view = page.locator(".view-menu");
  const language = page.locator(".language-menu");
  const open = async menu => {
    await menu.locator(":scope > summary").click();
    assert.ok(await menu.evaluate(node => node.open));
  };
  const closed = async menu => assert.equal(await menu.evaluate(node => node.open), false);
  await page.locator(".package-shell").waitFor();
  for (const menu of [file, view, language]) {
    await open(menu);
    await page.locator(".canvas-content").click({ position: { x: 360, y: 720 }, force: true });
    await closed(menu);
    await open(menu);
    await page.keyboard.press("Escape");
    await closed(menu);
    assert.ok(await menu.locator("summary").evaluate(el => el === document.activeElement));
  }
  await open(file);
  await view.locator("summary").focus();
  await page.keyboard.press("Enter");
  await closed(file);
  assert.ok(await view.evaluate(node => node.open));
  await open(language);
  await closed(view);
  const current = language.locator('[aria-pressed="true"]');
  assert.equal(await current.textContent(), "✓简体中文");
  await language.locator('[lang="en-US"]').click();
  await closed(language);
  assert.equal(await language.locator("summary").innerText(), "English");
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  await open(file);
  await file.getByText("Import main pack folder", { exact: true }).waitFor();
  await open(view);
  assert.doesNotMatch(await view.innerText(), /\p{Script=Han}/u);
  await open(language);
  assert.equal(await current.textContent(), "✓English");
  await language.locator('[lang="zh-CN"]').click();
  assert.equal(await language.locator("summary").innerText(), "简体中文");
  await page.setViewportSize({width:390,height:844});
  const compact = page.locator(".compact-menu");
  await open(compact);
  assert.ok(await compact.evaluate(node => node.open));
  await open(language);
  assert.ok(await compact.evaluate(node => node.open));
  await page.keyboard.press("Escape");
  await closed(language);
  assert.ok(await compact.evaluate(node => node.open));
  await page.keyboard.press("Escape");
  await closed(compact);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
