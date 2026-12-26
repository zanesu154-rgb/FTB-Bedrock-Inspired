import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

import { watchTransitions, verifyFrames, checkLanguage } from "./tour-checks.js";
assert.ok((await stat("public/tour/demo-project.json")).size <= 2_000_000);
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1536, height: 950 } });
  page.on("console", (m) => {
    if (m.text().startsWith("Tour")) console.log(m.text());
  });
  page.setDefaultTimeout(12000);
  const errors = [],
    writes = [],
    downloads = [];
  let requests = 0;
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error(error.message);
  });
  page.on("download", (download) => downloads.push(download.suggestedFilename()));
  page.on("request", (request) => {
    if (request.url().endsWith("tour/demo-project.json")) requests++;
  });
  await page.exposeFunction("trackWrite", (key) => writes.push(key));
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
  const click = (name) => dialog.getByRole("button", { name, exact: true }).click();
  const replay = async () => {
    await page.locator(".main-menu > summary").click();
    await page.getByRole("button", { name: "新手引导" }).click();
  };
  const snapshot = () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open("tzgq");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction(["projects", "sessions", "blobs"]);
            const blobs = tx.objectStore("blobs").getAll();
            const projects = tx.objectStore("projects").getAll(),
              sessions = tx.objectStore("sessions").getAll();
            tx.oncomplete = () => {
              db.close();
              resolve([projects.result, sessions.result, blobs.result]);
            };
          };
        }),
    );
  await dialog.getByText("要不要看引导？").waitFor();
  if (process.env.TOUR_SHOTS) await page.screenshot({ path: process.env.TOUR_SHOTS + "/prompt.png" });
  assert.equal(requests, 0);
  const before = await snapshot();
  writes.length = 0;
  await click("开始");
  assert.equal(await dialog.locator(".tour-chapter").count(), 7);
  assert.equal(requests, 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const ids = [
    "page select create rename backup restore",
    "file main append addons item block",
    "add drag link collect reward choice random rarity icon visibility",
    "player detail site-language preview-language validation export install",
    "mode skin theme background bounty pool refresh",
  ];
  const demo = page.frameLocator(".tour-dialog iframe");
  const action = (id) => demo.locator('[data-tour="' + id + '"]').first();
  for (let i = 0; i < ids.length; i++) {
    await page.locator(".tour-chapter").nth(i >= 2 ? i + 1 : i).click();
    for (const id of ids[i].split(" ")) {
      console.log("Checking", id);
      const step = page.locator('[data-step="' + id + '"]');
      await page.locator('[data-step="' + id + '"][data-stage="practice"]').waitFor();
      await page.locator(".tour-hole[data-active]").waitFor();
      await checkLanguage(page, "zh_CN");
      assert.equal(await page.evaluate((id) => window.demoSteps.has(id), id), true);
      assert.ok(await step.locator(".primary").isDisabled());
      const copy = await step.locator("p").textContent();
      if (id === "file") {
        await page.mouse.click(10, 600);
        assert.equal(await action("file-toggle").evaluate((el) => el.closest("details").open), false);
        await demo.locator('[data-tour="open-export"]').click({ force: true });
        assert.equal(await action("export").count(), 0);
      }
      if (id === "main" || id === "append") {
        assert.equal(
          await action(id + "-source")
            .locator("input")
            .evaluate((el) => el.multiple),
          id === "append",
        );
      }
      if (process.env.TOUR_SHOTS && ["main", "collect", "install"].includes(id))
        await page.screenshot({ path: process.env.TOUR_SHOTS + "/" + id + ".png" });

      for (let j = 0; j < 12; j++) {
        const a = await page.locator(".tour-hole").getAttribute("data-active");
        if (!a) break;
        console.log(a);
        if (i === 2 && ids[i].split(" ").indexOf(id) >= 3) {
          await page.evaluate((a) => window.checkPractice(a, "minecraft:book"), a);
          if (a === "resource-search") {
            const cancel = demo.locator("dialog[open] .modal-footer button.ghost");
            await page.mouse.click(10, 10);
            assert.ok(await action(a).isVisible(), "outside panel click closed picker");
            await cancel.click({ force: true });
            assert.ok(await action(a).isVisible(), "outside click must not close the resource picker");
          }
        }
        const node = ["entry-change", "entry-resource"].includes(a)
          ? demo.locator(
              '[data-entry-key^="' +
                (id === "collect" ? "conditions" : "rewards") +
                '/"]:last-of-type [data-tour="' +
                a +
                '"]',
            )
          : a === "rarity"
            ? demo.locator('[data-entry-key^="rewards/"] > .field > [data-tour="rarity"]').first()
            : action(a);
        if (
          process.env.TOUR_SHOTS &&
          [
            "entry-collect",
            "resource-confirm",
            "weight",
            "rarity",
            "graph-background",
            "backup-file",
            "entry-choice",
          ].includes(a)
        )
          await page.screenshot({ path: process.env.TOUR_SHOTS + "/" + id + "-" + a + ".png" });
        if (a === "amount") {
          await node.fill("3");
          assert.ok(await step.locator(".primary").isDisabled());
        }
        if (a === "rarity") {
          assert.equal(await node.locator("option").count(), 5);
          for (const value of ["uncommon", "epic", "legend", "common", "rare"]) {
            await node.selectOption(value);
            if (value !== "rare") assert.ok(await step.locator(".primary").isDisabled());
          }
        } else if (
          [
            "resource-search",
            "weight",
            "create-name",
            "name-input",
            "amount",
            "icon-search",
            "bounty-pool",
            "bounty-settings",
          ].includes(a)
        ) {
          const hint = await node.getAttribute("placeholder");
          assert.ok(hint);
          if (a === "amount") {
            await node.press("Tab");
            assert.equal(await node.inputValue(), "3");
          }
          await node.fill(hint.slice(0, -1));
          await node.press("Tab");
        } else if (a === "main-file" || a === "append-file") await action("sample").click();
        else if (a === "project-name") await node.dblclick();
        else if (a === "icon-result")
          await demo
            .locator(
              '[data-tour="icon-result"][title="' +
                (id === "icon" ? "minecraft:book" : "workshop:mosaic_" + id) +
                '"]',
            )
            .click();
        else if (a === "link-source" && id === "link") await node.click({ button: "right" });
        else if (a === "canvas" || id === "drag") {
          const { x, y, unit } = await action("link-source").evaluate((el) => {
            const b = el.getBoundingClientRect(),
              svg = el.closest("svg");
            return { x: b.x + b.width / 2, y: b.y + b.height / 2, unit: svg.getScreenCTM().a };
          });
          if (id === "drag") {
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + 16 * unit, y, { steps: 10 });
            await page.mouse.up();
            const released = await node.boundingBox();
            await page.mouse.move(x + 100, y + 75, { steps: 5 });
            assert.deepEqual(await node.boundingBox(), released);
            assert.equal(await demo.locator(".drag-coordinates").count(), 0);
          } else await page.mouse.dblclick(x + 65 * unit, y - 60 * unit);
        } else if (["theme", "preview-language", "skin", "visibility"].includes(a)) {
          const value = await node.evaluate((el) => [...el.options].find((o) => o.value !== el.value).value);
          await node.selectOption(value);
        } else await node.click();
        await page.waitForFunction((a) => document.querySelector(".tour-hole").dataset.active !== a, a);
        if (await page.locator('[data-stage="done"]').count()) break;
        await page.waitForFunction(
          () =>
            document.querySelector(".tour-hole").dataset.active || document.querySelector('[data-stage="done"]'),
        );
      }
      await page.locator('[data-stage="done"][data-checked="true"]').waitFor();

      if (id === "export") {
        const form = action("export");
        assert.ok(await form.getByRole("button", { name: "下载" }).isDisabled());
        const version = await form.locator("input").first().inputValue();
        await form.evaluate((node) => node.requestSubmit());
        assert.equal(await form.locator("input").first().inputValue(), version);
      }
      if (id.endsWith("language")) {
        assert.equal(await step.getAttribute("lang"), "zh-CN");
        assert.equal(await step.locator("p").textContent(), copy);
      }
      if (id === "preview-language") assert.equal(await action("preview-language").inputValue(), "en_US");
      await page.locator(".tour-controls .primary").click();
    }
    await dialog.locator(".tour-chapter").first().waitFor();
    assert.deepEqual(await snapshot(), before);
  }
  await click("跳过");
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(writes, []);
  assert.deepEqual(downloads, []);
  assert.deepEqual(errors, []);
  await verifyFrames(page, true);
  await page.reload();
  await page.locator(".locale-picker").waitFor();
  assert.equal(await dialog.count(), 0);
  await replay();
  await dialog.locator(".tour-chapter").nth(1).click();
  await dialog.locator('[data-stage="practice"]').waitFor();
  await click("跳过练习");
  await page.locator('[data-step="main"][data-stage="practice"]').waitFor();
  await page.locator('[data-active="main-file"]').waitFor();
  const picker = action("main-source").locator("input");
  await picker.setInputFiles({ name: "empty.zip", mimeType: "application/zip", buffer: Buffer.from("invalid") });
  await demo.locator(".pack-catalog-import [role=status]").filter({ hasText: "失败" }).waitFor();
  assert.ok(await dialog.locator(".primary").isDisabled());
  const own = new JSZip();
  own.file(
    "items/prism.json",
    JSON.stringify({ "minecraft:item": { description: { identifier: "local:prism" } } }),
  );
  await picker.setInputFiles({
    name: "prism.mcpack",
    mimeType: "application/zip",
    buffer: await own.generateAsync({ type: "nodebuffer" }),
  });
  await dialog.locator('[data-stage="done"]').waitFor();
  await demo
    .locator(".pack-catalog-import")
    .getByText(/prism.mcpack/)
    .waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(downloads, []);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
