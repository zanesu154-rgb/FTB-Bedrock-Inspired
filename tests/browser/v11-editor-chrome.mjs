import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const sample = "The quick brown fox jumps over the lazy dog";
const mojanglesCommit = "2949c81c02491bfe2e0d21ad964ce75d110f693e";
function mojanglesBytes() {
  try {
    return execFileSync("git", ["show", `${mojanglesCommit}:src/fonts/Mojangles.ttf`]);
  } catch {
    // A depth-1 checkout has no local object, and GitHub will not fetch a raw SHA as a ref.
    return execFileSync("curl", ["-fsSL", "--retry", "5", "--retry-all-errors", "--retry-delay", "2",
      `https://raw.githubusercontent.com/zanesu154-rgb/FTB-Bedrock-Inspired/${mojanglesCommit}/src/fonts/Mojangles.ttf`],
    { maxBuffer: 2_000_000 });
  }
}
const mojangles = mojanglesBytes().toString("base64");

try {
  const { port } = server.httpServer.address();
  const url = `http://127.0.0.1:${port}${base}`;
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  await skipStartupDialogs(page);
  await page.goto(url);
  await page.locator(".quest-map-svg").waitFor();

  const widths = await page.evaluate(async ({ sample, mojangles }) => {
    const face = new FontFace("MojanglesBaseline", `url(data:font/ttf;base64,${mojangles})`);
    await face.load();
    document.fonts.add(face);
    const measure = (family) => {
      const node = document.createElement("span");
      node.style.cssText = `position:absolute;left:-9999px;font:16px ${family};white-space:nowrap`;
      node.textContent = sample;
      document.body.append(node);
      const width = node.getBoundingClientRect().width;
      node.remove();
      return width;
    };
    await document.fonts.load("16px \"mac's Minecraft\"");
    await document.fonts.ready;
    return { baseline: measure("MojanglesBaseline"), current: measure("\"mac's Minecraft\", Unifont, sans-serif") };
  }, { sample, mojangles });
  const delta = Math.abs(widths.current - widths.baseline) / widths.baseline;
  assert.ok(delta <= 0.03, `font width ${widths.current} vs Mojangles ${widths.baseline} (${(delta * 100).toFixed(2)}%)`);

  const fits = async () => page.locator("#details-panel").evaluate(panel => {
    const nodes = [panel, ...panel.querySelectorAll(".prop, .prop-col")];
    return nodes.map(node => ({ className: node.className, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth }))
      .filter(row => row.scrollWidth > row.clientWidth + 1);
  });
  const openTabs = async () => {
    const tabs = page.locator("#details-panel .prop-tabs button");
    for (let i = 0; i < await tabs.count(); i++) await tabs.nth(i).click();
  };
  await page.locator("#details-panel .prop-tabs button").nth(0).click();
  const file = page.locator('[data-page-layers] input[type="file"]');
  await file.setInputFiles("tests/fixtures/addon-mini/MS_RP/textures/items/chenlusui.png");
  await page.locator("[data-layer-field='x']").waitFor();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    if (width === 390) {
      await page.locator(".phone-tabs button:last-child").click();
      await page.locator("#details-panel").waitFor();
    }
    await openTabs();
    await page.locator("#details-panel .prop-tabs button").nth(0).click();
    assert.deepEqual(await fits(), [], `zh overflow at ${width}`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("#details-panel .prop-tabs button").nth(2).click();
  const entry = page.locator('[data-lang-key="tzgq.campaign.trail.ready_desc"]');
  await entry.waitFor();
  assert.equal((await entry.locator(".field-label-text").innerText()).replace(/\s+/g, " "), "任务 · 准备出发 · 说明");
  assert.equal(await entry.locator(".field").getAttribute("title"), "tzgq.campaign.trail.ready_desc");
  assert.equal(await entry.locator(".field-label-text").innerText(), await entry.locator("input, textarea").first().getAttribute("aria-label"));
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await entry.locator("[data-copy-lang-key]").click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "tzgq.campaign.trail.ready_desc");

  await page.locator(".site-language").click();
  const vietnamese = page.locator('.language-menu button[lang="vi-VN"]');
  assert.equal((await vietnamese.innerText()).replace(/\s+/g, " ").trim(), "Tiếng Việt");
  await page.locator(".site-language").click();
  const preview = await page.locator(".locale-picker option[value='vi_VN']").innerText();
  assert.match(preview, /Tiếng Việt/);
  assert.match(preview, /需全局越南语包/);

  await page.evaluate(() => localStorage.setItem("tzgq.siteLocale", "en_US"));
  await page.reload();
  await page.locator(".quest-map-svg").waitFor();
  await page.locator("#details-panel .prop-tabs button").nth(0).click();
  await page.locator('[data-page-layers] input[type="file"]').setInputFiles("tests/fixtures/addon-mini/MS_RP/textures/items/chenlusui.png");
  await page.locator("[data-layer-field='x']").waitFor();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    if (width === 390) {
      await page.locator(".phone-tabs button:last-child").click();
      await page.locator("#details-panel").waitFor();
    }
    await openTabs();
    await page.locator("#details-panel .prop-tabs button").nth(0).click();
    await page.locator("[data-layer-field='x']").waitFor({ timeout: 4000 }).catch(() => {});
    assert.deepEqual(await fits(), [], `en overflow at ${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("#details-panel .prop-tabs button").nth(2).click();
  const english = page.locator('[data-lang-key="tzgq.campaign.trail.ready_desc"]');
  assert.match(await english.locator(".field-label-text").innerText(), /^Quest · .+ · Description$/);
} finally {
  await browser.close();
  await server.close();
}
