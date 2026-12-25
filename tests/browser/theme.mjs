import { skipStartupDialogs } from "./helpers/startup.mjs";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ locale: "zh-CN", colorScheme: "dark", viewport: { width: 1440, height: 900 } });
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const open = () => page.locator(".main-menu > summary").click();
    const root = () => page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return ["--bg", "--text", "--muted", "--accent"].map(name => style.getPropertyValue(name).trim().replace(/^#([a-f0-9])([a-f0-9])([a-f0-9])$/i, "#$1$1$2$2$3$3"));
    });
    await open();
    const theme = page.getByRole("combobox", { name: "编辑器主题" });
    assert.equal(await theme.inputValue(), "system");
    const dark = await root();
    assert.equal(dark[1], "#f5f4ee");
    assert.equal(await page.getByLabel("主文字", { exact: true }).getAttribute("value"), "#f5f4ee");
    const scene = page.locator(".package-shell.json-ui-scene");
    const simulatedColor = () => scene.evaluate(node => getComputedStyle(node).color);
    const game = await simulatedColor();
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    const light = await root();
    assert.ok(light.every((token, index) => token !== dark[index]));
    assert.equal(await simulatedColor(), game);
    await page.locator(".main-menu > summary").click();
    await page.locator(".topbar-actions").getByRole("button", { name: "导出附加包" }).click();
    const exportDialog = page.getByRole("dialog", { name: "导出 .mcaddon" });
    await exportDialog.waitFor();
    for (const field of await exportDialog.locator('input:not([type="checkbox"]), select, textarea').all()) {
      const ratio = await field.evaluate(element => {
        function luminance(css) {
          const rgb = css.match(/\d+/g).slice(0, 3).map(Number).map(value => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        }
        const style = getComputedStyle(element);
        const a = luminance(style.backgroundColor);
        const b = luminance(style.color);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      assert.ok(ratio >= 4.5, `Export form contrast: ${ratio}:1`);
    }
    await page.keyboard.press("Escape");
    await exportDialog.waitFor({ state: "hidden" });
    await open();
    await theme.selectOption("dark");
    assert.deepEqual(await root(), dark);
    await page.getByText("自选字色", { exact: true }).click();
    await page.getByLabel("主文字", { exact: true }).fill("#0b0d11");
    await page.getByRole("button", { name: "强调色 #166534" }).click();
    assert.equal(await page.getByText("当前主题下对比度不足，已暂停使用").count(), 2);
    assert.deepEqual(await root(), dark);
    await page.reload();
    await open();
    assert.equal(await theme.inputValue(), "dark");
    assert.equal(await page.getByLabel("主文字", { exact: true }).inputValue(), "#0b0d11");
    assert.equal(await page.getByLabel("强调色", { exact: true }).inputValue(), "#166534");
    assert.equal(await simulatedColor(), game);
    assert.deepEqual(await root(), dark);
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("btb.editorTheme")));
    await page.evaluate(() => localStorage.setItem("btb.editorTheme",
      JSON.stringify({ theme: "light", text: "#ffffff", accent: "#166534" })));
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    await open();
    assert.deepEqual(await saved(), { theme: "light", light: { accent: "#166534" }, dark: { text: "#ffffff" } });
    assert.equal((await root())[1], light[1]);
    assert.equal((await root())[3], "#166534");
    await mkdir("tests/browser/screenshots", { recursive: true });
    async function capture(mode, expected) {
      await theme.selectOption(mode);
      await open();
      await scene.waitFor();
      await page.locator(".current-tasks button.tree-btn").first().click();
      for (const selector of ['[data-tour="project-name"]', '.tree-children .tree-entry:visible', 'button.tree-btn:visible', '.canvas-tools select:visible', '.field input:visible:not([type=checkbox])']) {
        const field = page.locator(selector).first();
        await field.waitFor();
        assert.equal(await field.evaluate(el => getComputedStyle(el).color), expected, selector);
      }
      await page.screenshot({ path: `tests/browser/screenshots/theme-${mode}.png` });
      await open();
    }
    await capture("dark", "rgb(255, 255, 255)");
    await capture("light", "rgb(20, 20, 19)");
    await page.getByText("自选字色", { exact: true }).click();
    await page.getByLabel("主文字", { exact: true }).fill("#102030");
    await theme.selectOption("system");
    assert.deepEqual(await root(), [dark[0], "#ffffff", ...dark.slice(2)]);
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    assert.equal((await root())[1], "#102030");
    assert.equal((await root())[3], "#166534");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    assert.deepEqual(await root(), [dark[0], "#ffffff", ...dark.slice(2)]);
    assert.deepEqual(await saved(), { theme: "system", light: { text: "#102030", accent: "#166534" }, dark: { text: "#ffffff" } });
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
