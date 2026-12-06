import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ colorScheme: "dark", viewport: { width: 1440, height: 900 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const open = () => page.locator(".view-menu summary").click();
    const root = () => page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return ["--bg", "--text", "--muted", "--accent"].map(name => style.getPropertyValue(name).trim());
    });
    await open();
    const theme = page.getByRole("combobox", { name: "编辑器主题" });
    assert.equal(await theme.inputValue(), "system");
    const dark = await root();
    assert.equal(dark[1], "#e6e8ee");
    const scene = page.locator(".json-ui-scene");
    const simulatedColor = () => scene.evaluate(node => getComputedStyle(node).color);
    const game = await simulatedColor();
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    const light = await root();
    assert.ok(light.every((token, index) => token !== dark[index]));
    assert.equal(await simulatedColor(), game);
    await theme.selectOption("dark");
    assert.deepEqual(await root(), dark);
    await page.getByLabel("主文字", { exact: true }).fill("#0b0d11");
    await page.getByRole("button", { name: "强调色 #287451" }).click();
    await page.getByText(/低于 4.5:1/).first().waitFor();
    assert.equal((await root())[1], "#0b0d11");
    assert.equal((await root())[3], "#287451");
    await page.reload();
    await open();
    assert.equal(await theme.inputValue(), "dark");
    assert.equal(await page.getByLabel("主文字", { exact: true }).inputValue(), "#0b0d11");
    assert.equal(await page.getByLabel("强调色", { exact: true }).inputValue(), "#287451");
    assert.equal(await simulatedColor(), game);
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
