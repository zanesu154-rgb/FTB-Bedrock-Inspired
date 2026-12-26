import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The desktop tour's chapter on newer tools (docs/spec/phone-tour.md §3.2).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shots = process.env.BOARD_SHOTS;
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1536, height: 950 } });
  page.setDefaultTimeout(30000);
  const problems = [];
  page.on("pageerror", error => problems.push(error.message));
  page.on("console", message => { if (message.text().startsWith("Tour")) problems.push(message.text()); });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator("[data-quest]").first().waitFor();
  await page.waitForTimeout(500);
  const dialog = page.locator(".tour-dialog"), hole = page.locator(".tour-hole");
  assert.equal(await dialog.count(), 0, "people who saw the tour are not asked again");
  await page.locator(".main-menu > summary").click();
  await page.getByRole("button", { name: "新手引导", exact: true }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dialog.locator(".tour-chapter").last().click();
  const frame = page.frameLocator(".tour-dialog iframe");
  const target = name => frame.locator(`[data-tour="${name}"]`).first();
  try {
    for (const id of ["m-search", "m-box", "m-link", "m-recipe", "m-full", "m-menu"]) {
      // The box is drawn at normal speed; the other demonstrations jump ahead.
      await page.emulateMedia({ reducedMotion: id === "m-box" ? "no-preference" : "reduce" });
      if (id === "m-box") {
        const box = frame.locator("[data-marquee]");
        await box.waitFor();
        await page.waitForTimeout(600);
        assert.ok((await box.boundingBox()).width > 20);
        if (shots) await page.screenshot({ path: `${shots}/m-box-demo.png` });
      }
      await page.locator(`[data-step="${id}"][data-stage="practice"]`).waitFor();
      for (let j = 0; j < 14; j++) {
        await page.waitForFunction(() => document.querySelector(".tour-hole[data-active]") || document.querySelector('[data-stage="done"]'));
        if (await page.locator('[data-stage="done"]').count()) break;
        const name = await hole.getAttribute("data-active");
        if (shots) await page.screenshot({ path: `${shots}/${id}-${j}.png` });
        if (id === "m-box") {
          const box = async index => (await frame.locator("[data-quest]").nth(index).boundingBox());
          const a = await box(0), b = await box(1);
          const [from, to] = j === 0 ? [{ x: b.x + b.width + 6, y: Math.min(a.y, b.y) - 10 }, { x: a.x + a.width / 4, y: Math.max(a.y + a.height, b.y + b.height) + 6 }]
            : [{ x: a.x + a.width / 2, y: a.y + a.height / 2 }, { x: a.x + a.width / 2 + 30, y: a.y + a.height / 2 }];
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(to.x, to.y, { steps: 8 });
          await page.mouse.up();
          assert.equal(await target("project-name").count(), 1);
        } else if (["quest-query", "resource-search"].includes(name)) {
          await target(name).fill(await target(name).getAttribute("placeholder"));
        } else if (name === "quest-search") await page.keyboard.press("Control+f");
        else if (name === "book-target") await target(name).selectOption("full");
        else await target(name).click();
        // Two pickers in a row can put the same name in front again.
        await page.waitForFunction(old => document.querySelector(".tour-hole").dataset.active !== old || document.querySelector('[data-stage="done"]'), name);
      }
      await page.locator('[data-stage="done"]').waitFor();
      if (shots) await page.screenshot({ path: `${shots}/${id}-done.png` });
      await dialog.locator(".primary").click();
    }
  } catch (error) {
    console.log(problems, await page.locator(".tour-bubble").textContent());
    if (shots) await page.screenshot({ path: `${shots}/more-failed.png` });
    throw error;
  }
  await dialog.locator(".tour-chapter").first().waitFor();
  assert.deepEqual(problems, []);
  console.log("more tools ok");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
