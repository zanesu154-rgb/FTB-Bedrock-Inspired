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
  const site = page.locator(".site-language:visible");
  const locale = page.locator(".locale-picker");
  const font = selector => page.locator(selector).first().evaluate(el => getComputedStyle(el).fontFamily);
  await locale.selectOption("zh_CN");
  await site.click();
  await page.locator('.language-menu button[lang="en-US"]').click();
  await page.locator(".main-menu > summary").click();
  const panel = page.getByRole("group", { name: "Properties panel" });
  await panel.getByText("Docked").waitFor();
  await panel.getByText("Drawer").waitFor();
  assert.equal(await page.evaluate(async () => (await document.fonts.load(`16px "mac's Minecraft"`, "Properties")).length), 1);
  const uiFont = page.getByRole("combobox", { name: "Interface font" });
  assert.equal(await uiFont.inputValue(), "standard");
  assert.match(await font(".properties-mode button"), /^Inter/);
  const gameFont = () => page.locator(".package-shell").evaluate(el => {
    const probe = document.createElement("span");
    probe.style.fontFamily = "var(--game-font)";
    el.append(probe);
    const family = getComputedStyle(probe).fontFamily;
    probe.remove();
    return family;
  });
  assert.match(await font(".package-shell"), /^"mac's Minecraft", Unifont/);
  assert.equal(await font(".package-shell"), await gameFont());
  await uiFont.selectOption("pixel");
  assert.equal(await font(".package-shell"), await gameFont());
  assert.match(await font(".properties-mode button"), /^"mac's Minecraft"/);
  assert.match(await font(".package-shell"), /^"mac's Minecraft", Unifont/);
  await page.locator(".main-menu > summary").click();
  await page.locator('[data-quest="ready"] svg').first().click();
  const toolbar = page.locator(".entry-toolbar");
  await toolbar.waitFor();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 950 });
    if (width === 390) await page.locator(".phone-tabs button:last-child").click();
    await toolbar.waitFor();
    const rows = await toolbar.locator(".entry-toolbar-row").evaluateAll(nodes => nodes.map(row => {
      const label = document.createRange();
      label.selectNodeContents(row.querySelector("span"));
      const text = label.getBoundingClientRect();
      const icon = row.querySelector("button").getBoundingClientRect();
      return { x: icon.x, beside: icon.x >= text.right + 6, below: icon.top >= text.bottom,
        fits: row.scrollWidth <= row.clientWidth };
    }));
    assert.equal(rows.length, 2);
    assert.equal(rows[0].x, rows[1].x);
    assert.ok(rows.every(row => row.fits && row.beside), JSON.stringify(rows));
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  assert.equal(await page.locator(".prop .text-xs").first().evaluate(el => getComputedStyle(el).fontSize), "13px");
  await page.getByRole("button", { name: "Upload PNG icon" }).waitFor();
  assert.doesNotMatch(await page.locator(".prop").innerText(), /\p{Script=Han}/u);
  await site.click();
  await page.locator('.language-menu button[lang="zh-CN"]').click();
  await locale.selectOption("en_US");
  assert.match(await font("body"), /^"mac's Minecraft", Unifont/);
  await page.evaluate(async () => {
    const sample = document.createElement("span");
    sample.id = "mixed-font";
    sample.textContent = "收集BTB42";
    document.body.append(sample);
    await document.fonts.ready;
  });
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#mixed-font" });
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
  assert.deepEqual(Object.fromEntries(fonts.map(f => [f.familyName, f.glyphCount])), { Unifont: 2, "mac's Minecraft": 5 });
  assert.match(await font(".package-shell"), /^"mac's Minecraft"/);
  assert.equal(await font(".package-shell"), await gameFont());
  await page.locator(".main-menu > summary").click();
  await page.getByRole("combobox", { name: "界面字体" }).selectOption("standard");
  assert.match(await font(".package-shell"), /^"mac's Minecraft"/);
  assert.equal(await font(".package-shell"), await gameFont());
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
