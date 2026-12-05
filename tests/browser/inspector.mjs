import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ viewport: { width: 1600, height: 1600 } });
    await page.goto(`http://127.0.0.1:${port}${base}`);
    await page.locator('[data-quest="supplies"] svg').click();
    const form = page.locator(".inspector-quest");
    await form.waitFor();
    for (const label of ["条件", "奖励", "外观"]) {
      await form.locator("summary").filter({ hasText: new RegExp(`^${label}`) }).click();
    }
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".prop").evaluate(panel => { panel.scrollTop = 0; });
    const screenshot = process.argv[2] ?? `tests/browser/screenshots/${process.env.BASELINE === "1" ? "before" : "after"}.png`;
    await mkdir(dirname(screenshot), { recursive: true });
    await page.screenshot({ path: screenshot, animations: "disabled" });
    if (process.env.BASELINE !== "1") {
      assert(await form.locator(".entry-card").count() >= 2);
      assert.match(await form.locator("summary").filter({ hasText: /^条件/ }).locator(".section-summary-value").textContent(), /提交/);
      const displayText = form.getByRole("textbox", { name: "显示文字", exact: true });
      await displayText.fill("自定义补给要求");
      await displayText.press("Tab");
      const advanced = form.locator("summary").filter({ hasText: /^技术/ });
      await advanced.click();
      const textKey = form.getByRole("textbox", { name: "显示文字键", exact: true });
      assert.match(await textKey.inputValue(), /^tzgq\.campaign\.trail\.quest\.supplies\.cond\./);
      assert.equal(await textKey.getAttribute("readonly"), "");
      await displayText.fill("");
      await displayText.press("Tab");
      await textKey.waitFor({ state: "detached" });
      const square = form.getByRole("button", { name: "方形" });
      await square.click();
      assert.equal(await square.getAttribute("aria-pressed"), "true");
      await form.getByRole("button", { name: "选择…" }).click();
      const icons = page.getByRole("dialog", { name: "选择图标" });
      await icons.getByLabel("搜索图标").fill("minecraft:torch");
      await icons.locator('button[title="minecraft:torch"]').click();
      assert.equal(await form.locator('[data-issue-field="icon"]').inputValue(), "minecraft:torch");
      await form.locator("summary").filter({ hasText: /^依赖/ }).click();
      const tag = form.locator(".dependency-tag").first();
      await tag.hover();
      assert.equal(await page.locator('[data-quest="ready"]').getAttribute("data-dependency-highlight"), "true");
      const deps = form.getByLabel("前置任务");
      await deps.fill("nether");
      await form.locator(".dependency-options").getByText("没有匹配的任务").waitFor();
      await deps.fill("demo");
      await form.locator(".dependency-options").getByText("其他页", { exact: false }).first().waitFor();
      await deps.fill("hunter");
      await form.locator(".dependency-options button").click();
      assert.equal(await form.locator(".dependency-tag").count(), 2);
      await form.locator(".dependency-tag").last().getByRole("button").click();
      assert.equal(await form.locator(".dependency-tag").count(), 1);
      assert.equal(await page.locator(".canvas-actionbar").getByRole("button", { name: "+ 后继" }).getAttribute("title"), "Tab");
      const item = form.locator('[data-issue-field="conditions.0.itemId"]');
      await item.focus();
      await item.fill("");
      await item.press("Enter");
      await form.getByText("请输入有效的资源标识符。").waitFor();
      await page.locator(".issue-count").click();
      await page.waitForFunction(() => document.activeElement?.getAttribute("data-issue-field") === "conditions.0.itemId");
      assert.equal(await item.getAttribute("aria-invalid"), "true");
      for (const scope of [".current-tasks", ".tree-children"]) {
        assert(await page.locator(`${scope} [data-severity="error"]`).count() > 0);
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
