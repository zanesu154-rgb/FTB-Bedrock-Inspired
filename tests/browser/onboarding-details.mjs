import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
import { watchTransitions, checkLanguage } from "./tour-checks.js";
try {
  for (const locale of ["zh-CN", "en-US"]) {
    const page = await browser.newPage({ locale, viewport: { width: 1480, height: 900 }, reducedMotion: "reduce" });
    const zh = locale === "zh-CN";
    page.setDefaultTimeout(14000);
    const errors = [];
    page.on("console", (m) => {
      if (m.text().startsWith("Tour")) console.log(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    await watchTransitions(page);
    await page.getByRole("button", { name: zh ? "开始" : "Start", exact: true }).click();
    const chapter = page.locator(".tour-chapter").nth(2);
    assert.match(await chapter.innerText(), zh ? /推荐先看/ : /Recommended first/);
    await chapter.click();
    const frame = page.frameLocator(".tour-dialog iframe");
    const hole = page.locator(".tour-hole");
    const steps = {
      open: "link-source",
      stone:
        "detail-add-condition detail-collect resource-search pick-minecraft:stone resource-confirm detail-stone",
      diamond:
        "detail-add-reward detail-item resource-search pick-minecraft:diamond resource-confirm detail-diamond",
      count: "detail-diamond detail-quantity detail-count detail-count-confirm",
      choice: "detail-add-reward detail-choice detail-options",
      icon: "detail-edit detail-icon icon-search icon-result detail-edit",
      player: "detail-close player-toggle preview-node",
    };
    try {
      for (const [id, actions] of Object.entries(steps)) {
        await page.locator('[data-step="d-' + id + '"][data-stage="practice"]').waitFor();
        await checkLanguage(page, locale.replace("-", "_"));
        for (const a of actions.split(" ")) {
          console.log(locale, id, a);
          await page.locator('[data-active="' + a + '"]').waitFor();
          await page.evaluate((a) => window.checkPractice(a, "minecraft:diamond"), a);
          let node = frame.locator('[data-tour="' + a + '"]').first();
          if (a === "icon-result") node = frame.locator('[data-tour="icon-result"][title="minecraft:diamond"]');
          if (a === "preview-node") node = frame.locator('[data-preview-quest="q_wake"]').first();
          if (a === "link-source") await node.dblclick();
          else if (a === "detail-diamond" && id === "count") await node.click({ button: "right" });
          else if (["resource-search", "detail-count", "icon-search"].includes(a)) {
            if (a === "detail-count") {
              await node.fill("3");
              await node.press("Enter");
              assert.equal(await hole.getAttribute("data-active"), a);
              assert.ok(await page.locator(".tour-controls .primary").isDisabled());
              await node.clear();
            }
            await node.press("Tab");
          } else await node.click();
        }
        await page.locator('[data-stage="done"][data-checked="true"]').waitFor();
        if (id === "player") {
          assert.equal(await frame.locator("[data-tour-detail]").getAttribute("data-tour-detail"), "q_wake");
          assert.ok(await frame.locator('[data-tour="player"] [data-ui-control="body"]').first().isVisible());
        }
        await page.locator(".tour-controls .primary").click();
      }
      await chapter.waitFor();
      const stats = await page.evaluate(() => window.tourFrames);
      assert.deepEqual(stats.errors, []);
      assert.equal(stats.results, 7);
      assert.equal(stats.popovers, 6, "three adjacent popovers in both demonstration and practice");
      assert.equal(stats.actions, Object.values(steps).join(" ").split(" ").length);
      assert.deepEqual(errors, []);
    } catch (error) {
      console.log(await hole.count(), await page.evaluate(() => window.tourFrames));
      await page.screenshot({ path: "/tmp/d-fail.png" });
      throw error;
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
