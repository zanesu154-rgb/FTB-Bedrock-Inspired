import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;

try {
  for (const tour of [false, true]) {
    const page = await browser.newPage({
      locale: tour ? "zh-CN" : "en-US",
      viewport: { width: 1480, height: 900 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(15000);
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route("**/template/preview.zip*", async (route) => {
      if (!tour || route.request().frame().parentFrame()) await gate;
      await route.continue();
    });
    if (!tour) await skipStartupDialogs(page);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    if (!tour) {
      await page.evaluate(() => {
        window.opened = [];
        new MutationObserver((records) => {
          for (const record of records)
            for (const el of record.addedNodes)
              if (el instanceof HTMLElement && el.matches(".detail-editor"))
                window.opened.push(el.dataset.detailEditor);
        }).observe(document.body, { childList: true, subtree: true });
      });
      const nodes = page.locator(".quest-map-svg [data-quest]");
      const first = nodes.first(),
        second = nodes.nth(1);
      await first.dblclick();
      const status = page.locator(".detail-preparing");
      await status.waitFor();
      assert.equal(await status.textContent(), "Preparing…");
      await second.dblclick();
      const id = await second.getAttribute("data-quest");
      assert.deepEqual(await page.evaluate(() => window.opened), []);
      release();
      await page.locator(".detail-editor").waitFor();
      await status.waitFor({ state: "detached" });
      assert.deepEqual(await page.evaluate(() => window.opened), [id]);
    } else {
      await page.getByRole("button", { name: "开始", exact: true }).click();
      await page.locator(".tour-chapter").nth(2).click();
      const frame = page.frameLocator(".tour-dialog iframe");
      const node = frame.locator('[data-tour="link-source"]');
      await frame.locator('[data-demo-step="d-open"]').waitFor();
      const bubble = page.locator(".tour-bubble");
      assert.match(await bubble.innerText(), /正在准备/);
      const snapshot = () =>
        frame
          .locator(".quest-map-svg")
          .evaluate((svg) =>
            [...svg.querySelectorAll("[data-quest]")].map((n) => [n.dataset.quest, n.getAttribute("transform")]),
          );
      const before = await snapshot();
      const box = await node.boundingBox();
      const next = await bubble.locator(".primary").boundingBox();
      for (let i = 0; i < 3; i++) {
        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.click(next.x + 10, next.y + 10);
        await page.keyboard.press("Enter");
      }
      // Longer than the old missing-target timeout.
      await page.waitForTimeout(3300);
      assert.equal(await bubble.getAttribute("data-stage"), "loading");
      assert.equal(await frame.locator(".detail-editor").count(), 0);
      release();
      await page.locator('[data-active="link-source"]').waitFor();
      assert.equal(await bubble.getAttribute("data-step"), "d-open");
      assert.equal(await bubble.getAttribute("data-stage"), "practice");
      assert.deepEqual(await snapshot(), before);
      assert.equal(await frame.locator(".detail-editor").count(), 0);
      await node.dblclick();
      await page.locator('[data-stage="done"]').waitFor();
      await bubble.locator(".primary").click();
      await page.locator('[data-active="detail-add-condition"]').waitFor();
      assert.equal(await bubble.getAttribute("data-step"), "d-stone");
      assert.ok(await bubble.locator(".primary").isDisabled());
      assert.equal(await frame.locator(".detail-entry").count(), 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
