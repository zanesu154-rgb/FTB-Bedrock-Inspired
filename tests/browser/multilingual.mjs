import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const registry = JSON.parse(readFileSync("src/i18n/locales.json", "utf8"));
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "pt-PT", viewport: { width: 1600, height: 960 } });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const menu = page.locator(".language-menu:visible");
  const button = menu.locator("summary");
  assert.equal(await button.innerText(), "Português (Brasil)");
  for (const [id, row] of Object.entries(registry)) {
    if (!row.published) continue;
    const dictionary = JSON.parse(readFileSync(`src/i18n/messages/${id}.json`, "utf8"));
    await button.click();
    if (process.env.LANGUAGE_SHOTS && id === "en_US") await page.screenshot({ path: process.env.LANGUAGE_SHOTS + "/menu.png" });
    const option = menu.locator(`button[lang="${row.tag}"]`);
    await option.click();
    await page.waitForFunction(title => document.title === title, dictionary["ui.btbQuestEditor"]);
    assert.equal(await button.innerText(), row.label);
    if (row.notice) {
      await button.click();
      const label = (await option.innerText()).replace(/✓/g, "").replace(/\s+/g, " ").trim();
      assert.equal(label, row.label);
      assert.equal(label.includes(dictionary[row.notice]), false);
      await button.click();
      const preview = await page.locator(".locale-picker option[value='" + id + "']").innerText();
      assert.ok(preview.includes(dictionary[row.notice]));
    }
    assert.equal(await page.locator(".locale-picker").inputValue(), "pt_BR");
    assert.ok(await page.locator(".file-menu summary:visible").first().innerText().then(label => label.includes(dictionary["ui.file"])));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (process.env.LANGUAGE_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: process.env.LANGUAGE_SHOTS + "/" + id + ".png" });
    }
  }
  await page.locator('[data-tour="player-toggle"]').click();
  for (const id of Object.keys(registry).filter(id => registry[id].published)) {
    await page.locator(".locale-picker").selectOption(id);
    await page.locator('.package-shell[lang="' + id + '"]').waitFor();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
