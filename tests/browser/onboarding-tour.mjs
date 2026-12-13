import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// Start before React handles navigation. Measure the actual aperture on every
// animation frame, including frames where the target is absent or remounted.
async function watchTransitions(page) {
  await page.evaluate(() => {
    const stats = window.tourFrames = { errors: [], moves: 0, frames: 0, waiting: 0 };
    window.checkViewport = () => {
      const dialog = document.querySelector(".tour-dialog");
      const doc = dialog.querySelector("iframe").contentDocument;
      const port = doc.querySelector(".package-viewport");
      if (!port) return "missing preview viewport";
      if (!dialog.dataset.mountId) {
        dialog.dataset.mountId = port.dataset.mountId = crypto.randomUUID();
      }
      if (port.dataset.mountId !== dialog.dataset.mountId) return "remounted preview viewport";
      for (const node of port.querySelectorAll("[data-quest], [data-ui-control]")) {
        if (!node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const { width, height } = node.getBoundingClientRect();
        if (width && height) return null;
      }
      return "empty canvas or preview";
    };
    document.addEventListener("click", event => {
      if (!event.target.closest(".tour-controls button")) return;
      const dialog = document.querySelector(".tour-dialog");
      const hole = dialog?.querySelector(".tour-hole");
      if (!hole || hole.hidden) return;
      const rect = () => {
        const { x, y, width, height } = hole.getBoundingClientRect();
        return [x, y, width, height].join();
      };
      const start = rect();
      function sample() {
        if (!dialog.isConnected) return;
        stats.frames++;
        const error = window.checkViewport();
        if (error) stats.errors.push(error);
        const style = getComputedStyle(hole);
        const { width, height } = hole.getBoundingClientRect();
        if (!hole.isConnected || hole.hidden || !width || !height || style.visibility !== "visible" ||
            +style.opacity === 0 || style.boxShadow === "none" || dialog.querySelector(".tour-loading"))
          stats.errors.push("missing or covered aperture");
        if (hole.getAnimations().length) stats.moves++;
        if (dialog.querySelector("[data-step]")) return;
        if (hole.dataset.moving !== "true") {
          stats.waiting++;
          if (rect() !== start) stats.errors.push("aperture changed while waiting");
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }, true);
  });
}
async function verifyFrames(page, reduced) {
  const stats = await page.evaluate(() => window.tourFrames);
  console.log("Tour frames", stats);
  assert.deepEqual(stats.errors, []);
  assert.ok(stats.frames > 0 && stats.waiting > 0);
  assert.equal(stats.moves > 0, !reduced);
}

async function checkLanguage(page, locale) {
  const demo = page.frameLocator(".tour-dialog iframe");
  assert.equal(await page.evaluate(() => window.checkViewport()), null);
  const lang = locale.replace("_", "-");
  assert.equal(await demo.locator('[data-tour="site-language"] [aria-pressed=true]').getAttribute("lang"), lang);
  assert.equal(await demo.locator('[data-tour="preview-language"]').inputValue(), locale);
  assert.equal(await page.locator(".tour-bubble").getAttribute("lang"), lang);
}

assert.ok((await stat("public/tour/demo-project.json")).size <= 2_000_000);
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1536, height: 950 } });
  page.setDefaultTimeout(12000);
  const errors = [], writes = [], downloads = [];
  let requests = 0;
  page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
  page.on("download", download => downloads.push(download.suggestedFilename()));
  page.on("request", request => { if (request.url().endsWith("tour/demo-project.json")) requests++; });
  await page.exposeFunction("trackWrite", key => writes.push(key));
  await page.addInitScript(() => {
    const tx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === "readwrite") window.trackWrite(String(args[0]));
      return tx.apply(this, args);
    };
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== "btb.tour.v1.seen") window.trackWrite(key);
      return set.call(this, key, value);
    };
  });
  await page.goto(url);
  await watchTransitions(page);
  const dialog = page.locator(".tour-dialog");
  const click = name => dialog.getByRole("button", { name, exact: true }).click();
  const replay = async () => {
    await page.locator(".file-menu summary").click();
    await page.getByRole("button", { name: "新手引导" }).click();
  };
  const snapshot = () => page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("tzgq");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(["projects", "sessions"]);
      const projects = tx.objectStore("projects").getAll(), sessions = tx.objectStore("sessions").getAll();
      tx.oncomplete = () => { db.close(); resolve([projects.result, sessions.result]); };
    };
  }));
  await dialog.getByText("要不要看引导？").waitFor();
  if (process.env.TOUR_SHOTS) await page.screenshot({ path: process.env.TOUR_SHOTS + "/prompt.png" });
  assert.equal(requests, 0);
  const before = await snapshot();
  writes.length = 0;
  await click("开始");
  const ids = ["file", "tree", "canvas", "link", "conditions", "rewards", "player",
    "site-language", "preview-language", "validation", "mode", "bounty", "export"];
  const demo = page.frameLocator(".tour-dialog iframe");
  async function check(i) {
    const id = ids[i];
    console.log("Checking", id);
    await dialog.locator(`[data-step="${id}"]`).getByText(`${i+1}/13`, { exact: true }).waitFor();
    const target = demo.locator(`[data-tour="${id}"]`);
    await target.waitFor();
    await checkLanguage(page, "zh_CN");
    if (id === "site-language") {
      assert.equal(await target.evaluate(el => el.matches("details.language-menu")), true);
      await target.locator("summary.site-language").waitFor();
      assert.equal(await target.locator("button[lang][aria-pressed=true]").count(), 1);
    }
    assert.equal(await demo.locator('[data-tour="bounty"]').getAttribute("aria-current"), String(id === "bounty"));
    assert.equal(await demo.locator('[data-tour="file"]').isVisible(), id === "file");
    assert.equal(await demo.locator('[data-tour="export"]').isVisible(), id === "export");
    assert.equal(await demo.getByRole("button", { name: "玩家视角", exact: true }).getAttribute("aria-pressed"), String(id === "player"));
    const expanded = await demo.locator('details[data-tour][open]').evaluateAll(nodes => nodes.map(n => n.dataset.tour));
    assert.deepEqual(expanded, ["conditions", "rewards"].includes(id) ? [id] : []);
    if (id === "player") await demo.locator("[data-preview-quest]").first().waitFor();
    if (id !== "link") assert.equal(await demo.locator('[data-tour="link"]').count(), 0);
    const box = await target.boundingBox(), hole = await dialog.locator(".tour-hole").boundingBox();
    assert.ok(box.width && box.height && Math.abs(hole.x - Math.max(0, box.x)) < 2 && Math.abs(hole.y - Math.max(0, box.y)) < 2);
    if (process.env.TOUR_SHOTS) await page.screenshot({ path: process.env.TOUR_SHOTS + "/" + id + ".png" });
  }
  for (let i = 0; i < ids.length; i++) {
    await check(i);
    if (!i) {
      await page.mouse.click(10, 600);
      await page.setViewportSize({ width: 1440, height: 900 });
      await dialog.locator('[data-step="file"]').waitFor();
    }
    if ([1, 2, 5, 7, 11].includes(i)) {
      await click("上一步");
      await check(i - 1);
      await click("下一步");
      await check(i);
    }
    if (i < 12) await click("下一步");
  }
  const form = demo.locator('[data-tour="export"]');
  assert.ok(await form.getByRole("button", { name: "下载" }).isDisabled());
  const version = await form.locator("input").first().inputValue();
  await form.evaluate(node => node.requestSubmit());
  await click("上一步");
  await check(11);
  await click("下一步");
  await check(12);
  assert.equal(await form.locator("input").first().inputValue(), version);
  await click("完成");
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(downloads, []);
  assert.deepEqual(writes, []);
  await verifyFrames(page, false);
  await page.reload();
  await watchTransitions(page);
  await page.locator(".locale-picker").waitFor();
  assert.equal(await dialog.count(), 0);
  for (const esc of [false, true]) {
    await replay();
    await check(0);
    if (esc) {
      // Mutate only the disposable editor, then hide the next target to test timeout recovery.
      await demo.locator('[data-tour="file"] input').first().evaluate(field => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, "Discard this demo");
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
      await demo.locator("body").evaluate(body => {
        const style = document.createElement("style");
        style.textContent = '[data-tour="tree"] {display:none!important}';
        body.appendChild(style);
      });
      await click("下一步");
      await check(2);
      await page.keyboard.press("Escape");
    }
    else await click("跳过");
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(await snapshot(), before);
  }
  assert.deepEqual(downloads, []);
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
  await verifyFrames(page, false);
  const english = await browser.newPage({ locale: "en-GB", reducedMotion: "reduce", viewport: { width: 1366, height: 768 } });
  await english.addInitScript(() => {
    for (const key of ["getItem", "setItem"]) {
      const original = Storage.prototype[key];
      Storage.prototype[key] = function (...args) {
        if (args[0] === "btb.tour.v1.seen") throw new DOMException("Blocked");
        return original.apply(this, args);
      };
    }
  });
  await english.goto(url);
  await watchTransitions(english);
  await english.getByText("Take a quick tour?").waitFor();
  await english.getByRole("button", { name: "Start", exact: true }).click();
  await english.getByText(/Create a project, import a backup/).waitFor();
  for (const id of ids) {
    if (id !== "file") await english.locator(".tour-controls .primary").click();
    await english.locator(`.tour-bubble[data-step="${id}"]`).waitFor();
    await checkLanguage(english, "en_US");
  }
  await verifyFrames(english, true);
  await english.keyboard.press("Escape");
  await english.locator(".tour-dialog").waitFor({ state: "detached" });
  await english.setViewportSize({ width: 900, height: 768 });
  await english.setViewportSize({ width: 1366, height: 768 });
  await english.locator(".file-menu summary").click();
  await english.getByRole("button", { name: "Take a tour" }).waitFor();
  assert.equal(await english.locator(".tour-dialog").count(), 0);
  await english.close();

  // The user's preview can differ from a manual site override.
  const manual = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  await manual.addInitScript(() => {
    if (window === window.top) localStorage.setItem("tzgq.siteLocale", "en_US");
  });
  await manual.goto(url);
  await watchTransitions(manual);
  await manual.getByRole("button", { name: "Start", exact: true }).click();
  await manual.locator('.tour-bubble[data-step="file"]').waitFor();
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
  await new Promise(resolve => server.httpServer.close(resolve));
}
