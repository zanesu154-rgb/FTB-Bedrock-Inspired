import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
assert.deepEqual(JSON.parse(await readFile("dist/version.json", "utf8")), { version });
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN" });
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  await page.addInitScript(() => {
    const interval = window.setInterval.bind(window);
    window.setInterval = (fn, delay, ...args) => {
      if (delay === 1800000) window.checkVersion = fn;
      return interval(fn, delay, ...args);
    };
  });
  let latest = version;
  let hits = 0;
  await page.route("**/version.json?*", route => {
    assert.match(route.request().url(), /\?t=\d+$/);
    hits++;
    return latest ? route.fulfill({ json: { version: latest } }) : route.abort();
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const ready = () => page.waitForFunction(() => typeof window.checkVersion === "function");
  await ready();
  const banner = page.locator(".update-banner");
  const check = () => page.evaluate(() => window.checkVersion());
  await check();
  latest = "";
  await check();
  assert.equal(await banner.count(), 0);
  latest = "99.1.0";
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await banner.getByText(/v99\.1\.0/).waitFor();
  await banner.getByRole("button", { name: "关闭" }).click();
  await check();
  assert.equal(await banner.count(), 0);
  latest = "99.2.0";
  await check();
  await page.locator('[data-tour="project-name"]').dblclick();
  const name = page.locator('[data-tour="name-input"]');
  await name.fill("Before refresh");
  await name.evaluate(el => {
    el.blur();
    document.querySelector(".update-banner button").click();
  });
  await banner.getByText(/稍后再刷新/).waitFor();
  await page.locator(".save-status").filter({ hasText: "已保存到本浏览器" }).waitFor();
  const [nav] = await Promise.all([page.waitForNavigation(), banner.getByText(/v99\.2\.0/).click()]);
  assert.ok(nav);
  await page.locator('[data-tour="project-name"][title="Before refresh"]').waitFor();
  await ready();
  latest = "99.1.0";
  await check();
  assert.equal(await banner.count(), 0);
  assert.ok(hits >= 6);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
