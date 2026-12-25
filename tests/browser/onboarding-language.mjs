import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

import { watchTransitions, verifyFrames, checkLanguage } from "./tour-checks.js";
assert.ok((await stat("public/tour/demo-project.json")).size <= 2_000_000);
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
try {
  const ids = [
    "page select create rename backup restore",
    "file main append addons item block",
    "d-open d-stone d-diamond d-count d-choice d-icon d-player",
    "add drag link collect reward choice random rarity icon visibility",
    "player detail site-language preview-language validation export install",
    "mode skin theme background bounty pool refresh",
  ];
  const english = await browser.newPage({
    locale: "en-GB",
    reducedMotion: "reduce",
    viewport: { width: 1366, height: 768 },
  });
  await english.addInitScript(() => {
    for (const key of ["getItem", "setItem"]) {
      const original = Storage.prototype[key];
      Storage.prototype[key] = function (...args) {
        if (args[0] === "btb.tour.v1.seen") throw new DOMException("Blocked");
        return original.apply(this, args);
      };
    }
  });
  english.on("console", message => {
    if (message.text().startsWith("Tour")) console.log(message.text());
  });
  await english.goto(url);
  await watchTransitions(english);
  await english.getByText("Take a quick tour?").waitFor();
  await english.getByRole("button", { name: "Start", exact: true }).click();
  for (let i = 0; i < ids.length; i++) {
    await english.locator(".tour-chapter").nth(i).click();
    for (const id of ids[i].split(" ")) {
      await english.locator('[data-step="' + id + '"][data-stage="practice"]').waitFor();
      await english.locator(".tour-hole[data-active]").waitFor();
      await checkLanguage(english, "en_US");
      if (id === ids[i].split(" ")[1]) {
        // Cross a step boundary both ways in each chapter, including player → detail.
        await english.getByRole("button", { name: "Previous", exact: true }).click();
        await english.locator('[data-step="' + ids[i].split(" ")[0] + '"][data-stage="practice"]').waitFor();
        await english.getByRole("button", { name: "Skip practice", exact: true }).click();
        await english.locator('[data-step="' + id + '"][data-stage="practice"]').waitFor();
        await english.locator(".tour-hole[data-active]").waitFor();
      }
      if (id === "site-language" || id === "preview-language") {
        const bubble = english.locator(".tour-bubble");
        const copy = await bubble.locator("p").textContent();
        const frame = english.frameLocator(".tour-dialog iframe");
        if (id === "site-language") {
          await frame.locator('[data-tour="language-toggle"]').click();
          await english.locator('[data-active="other-language"]').waitFor();
          await frame.locator('[data-tour="other-language"]').click();
        } else await frame.locator('[data-tour="preview-language"]').selectOption("zh_CN");
        await english.locator('[data-stage="done"]').waitFor();
        assert.equal(await bubble.getAttribute("lang"), "en-US");
        assert.equal(await bubble.locator("p").textContent(), copy);
        await english.locator('[data-stage="done"] .primary').click();
      } else await english.getByRole("button", { name: "Skip practice", exact: true }).click();
    }
  }
  await verifyFrames(english, true);
  await english.keyboard.press("Escape");
  await english.locator(".tour-dialog").waitFor({ state: "detached" });
  await english.setViewportSize({ width: 900, height: 768 });
  await english.setViewportSize({ width: 1366, height: 768 });
  await english.locator(".main-menu > summary").click();
  await english.getByRole("button", { name: "Take a tour" }).waitFor();
  assert.equal(await english.locator(".tour-dialog").count(), 0);
  await english.close();

  // The user's preview can differ from a manual site override.
  const manual = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  await manual.addInitScript(() => {
    if (window === window.top) localStorage.setItem("tzgq.siteLocale", "en_US");
  });
  await manual.goto(url);
  // A fresh preview inherits the selected site language. Choose a distinct
  // project language explicitly before checking that the tour preserves it.
  await manual.getByRole("button", { name: "Skip", exact: true }).click();
  assert.equal(await manual.locator(".locale-picker").inputValue(), "en_US");
  await manual.locator(".locale-picker").selectOption("zh_CN");
  await watchTransitions(manual);
  await manual.locator(".main-menu > summary").click();
  await manual.getByRole("button", { name: "Take a tour" }).click();
  await manual.locator(".tour-chapter").nth(1).click();
  await manual.locator('[data-stage="demo"]').waitFor();
  await manual.getByRole("button", { name: "Pause", exact: true }).click();
  await manual.getByRole("button", { name: "Resume", exact: true }).click();
  await manual.getByRole("button", { name: "Skip demo", exact: true }).click();
  await manual.getByRole("button", { name: "Hint", exact: true }).click();
  await manual.locator('[data-stage="practice"]').waitFor();
  await manual.getByRole("button", { name: "Skip practice", exact: true }).click();
  await manual.locator('[data-step="main"][data-stage="practice"]').waitFor();
  await manual.getByRole("button", { name: "Previous", exact: true }).click();
  await manual.locator('[data-step="file"][data-stage="practice"]').waitFor();
  // Skip a missing pack selector without losing the last aperture or viewport.
  await manual
    .frameLocator(".tour-dialog iframe")
    .locator("body")
    .evaluate((body) => {
      const style = document.createElement("style");
      style.textContent = '[data-demo-step="main"] [data-tour="main-file"] { display:none!important }';
      body.appendChild(style);
    });
  await manual.getByRole("button", { name: "Skip practice", exact: true }).click();
  await manual.locator('[data-step="append"][data-stage="practice"]').waitFor();
  await verifyFrames(manual, false);
  await checkLanguage(manual, "en_US");
  await manual.keyboard.press("Escape");
  await manual.locator(".tour-dialog").waitFor({ state: "detached" });
  assert.equal(await manual.locator(".locale-picker").inputValue(), "zh_CN");
  assert.equal(await manual.evaluate(() => localStorage.getItem("tzgq.siteLocale")), "en_US");
  await manual.close();
  const narrow = await browser.newPage({ viewport: { width: 900, height: 900 } });
  await narrow.goto(url);
  await narrow.locator(".locale-picker").waitFor();
  assert.equal(await narrow.locator(".tour-dialog").count(), 0);
  assert.equal(await narrow.getByText("Take a tour").count(), 0);
  assert.equal(await narrow.evaluate(() => localStorage.getItem("btb.tour.v1.seen")), null);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
