import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const compareVersion = (a, b) => {
  const right = b.split(".").map(Number);
  for (const [i, part] of a.split(".").entries()) if (Number(part) !== right[i]) return Number(part) - right[i];
  return 0;
};
const releases = (await readdir("src/whatsNew")).filter(name => /^\d+\.\d+\.\d+\.json$/.test(name))
  .map(name => name.slice(0, -5)).filter(entry => compareVersion(entry, version) <= 0)
  .sort((a, b) => compareVersion(b, a));
const earlierText = JSON.parse(await readFile("src/i18n/messages/en_US.json", "utf8"))["news.earlier"];
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
  for (const key of ["btb.tour.v1.seen", "btb.editorTheme", "tzgq.advanced", null]) {
    // Narrow layout isolates notes from the desktop onboarding prompt.
    const old = await browser.newPage({ viewport: { width: 900, height: 780 } });
    old.setDefaultTimeout(10000);
    if (key) await old.addInitScript(k => localStorage.setItem(k, "1"), key);
    await old.goto(url);
    if (!key) {
      // Keep only the persisted sample project from a previous visit.
      await old.waitForFunction(() => localStorage.getItem("tzgq.seenVersion") !== null);
      await old.evaluate(() => localStorage.clear());
      await old.reload();
    }
    const notes = old.locator(".whats-new");
    await notes.waitFor();
    const versions = await notes.locator("h3").allTextContents();
    // Returning users count as having seen 1.3.0: newest first, at most five versions, never 1.3.0 itself.
    const shown = versions.map(title => title.split(" ")[0].slice(1));
    const pending = releases.filter(entry => compareVersion(entry, "1.3.0") > 0);
    assert.equal(shown[0], version, key ?? "IndexedDB");
    assert.deepEqual(shown, pending.slice(0, 5), key ?? "IndexedDB");
    assert.ok(!shown.includes("1.3.0"));
    assert.equal(await notes.getByText(earlierText).count() > 0, pending.length > 5, key ?? "IndexedDB");
    assert.equal(await old.evaluate(() => localStorage.getItem("tzgq.seenVersion")), null);
    await old.keyboard.press("Escape");
    await notes.waitFor({ state: "hidden" });
    assert.equal(await old.evaluate(() => localStorage.getItem("tzgq.seenVersion")), version);
    await old.close();
  }
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  const seen = () => page.evaluate(() => localStorage.getItem("tzgq.seenVersion"));
  const news = page.locator(".whats-new");
  const tour = page.locator(".tour-dialog");
  await page.goto(url);
  await tour.getByText("要不要看引导？").waitFor();
  assert.equal(await seen(), version);
  assert.equal(await news.count(), 0);
  await page.evaluate(() => localStorage.setItem("tzgq.seenVersion", "1.2.0"));
  await page.reload();
  await tour.getByText("要不要看引导？").waitFor();
  assert.equal(await seen(), "1.2.0");
  assert.equal(await news.count(), 0);
  await page.keyboard.press("Escape");
  await tour.waitFor({ state: "hidden" });
  assert.equal(await news.count(), 0);
  await page.reload();
  await news.waitFor();
  assert.equal(await seen(), "1.2.0");
  const titles = await news.locator("h3").allTextContents();
  assert.ok(titles[0].startsWith("v" + version + " "));
  assert.ok(titles.length >= 2 && titles.length <= 5);
  // The link in the text is not selected from the start, but Tab still reaches it.
  assert.notEqual(await page.evaluate(() => document.activeElement.tagName), "A");
  assert.ok(await page.evaluate(() => !!document.activeElement.closest("dialog")));
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.tagName), "A");
  assert.match(await news.getByRole("link").getAttribute("href"), /\/blob\/main\/CHANGELOG.md$/);
  await page.getByRole("button", { name: "知道了" }).click();
  assert.equal(await seen(), version);
  await page.reload();
  await page.locator(".main-menu > summary").click();
  assert.equal(await news.count(), 0);
  await page.getByRole("button", { name: "更新日志" }).click();
  const picker = news.locator("select");
  assert.equal(await picker.inputValue(), version);
  await picker.selectOption("1.2.1");
  assert.match(await news.locator("h3").innerText(), /^v1\.2\.1/);
  await page.keyboard.press("Escape");
  assert.equal(await seen(), version);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.locator(".main-menu > summary").click();
  await page.getByRole("button", { name: "更新日志" }).click();
  await news.waitFor();
  assert.notEqual(await page.evaluate(() => document.activeElement.tagName), "A");
  assert.equal(await news.evaluate(el => el.closest("form").offsetWidth), 390);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
