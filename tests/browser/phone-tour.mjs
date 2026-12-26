import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// The tour for phones: every step demonstrated, then done by touch (docs/spec/phone-tour.md).
const size = ["demo-phone.json", "art-phone.ndjson"].reduce((sum, name) => sum + statSync("dist/tour/" + name).size, 0);
console.log("Phone sample", size);
if (!process.env.CI) assert.ok(size <= 300_000);
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
const shots = process.env.BOARD_SHOTS;
const chapters = [["p-page", "p-canvas", "p-select", "p-player"], ["p-add", "p-title", "p-collect", "p-reward", "p-link", "p-claim"],
  ["p-target", "p-export", "p-install", "p-menu"]];

let current;
async function open(options) {
  const context = await browser.newContext({ isMobile: true, hasTouch: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const problems = [];
  current = { page, problems };
  page.on("pageerror", error => problems.push(error.message));
  page.on("download", () => problems.push("download"));
  page.on("console", message => { if (message.text().startsWith("Tour")) problems.push(message.text()); });
  return { context, page, problems };
}
const snapshot = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([key]) => key !== "btb.tour.phone.v1.seen").sort()));

async function walk({ width, height, locale }) {
  const { context, page, problems } = await open({ locale, viewport: { width, height } });
  const touch = await context.newCDPSession(page);
  const gesture = async (from, to) => {
    const send = (type, points) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
    await send("touchStart", from);
    for (let i = 1; i <= 8; i++) await send("touchMove", from.map((p, n) => ({ x: p.x + (to[n].x - p.x) * i / 8, y: p.y + (to[n].y - p.y) * i / 8 })));
    await send("touchEnd", []);
  };
  // The pickers show every item the site has a picture for, not only those in the sample.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.route("**/editor-art/**", route => route.request().url().endsWith("index.json")
    ? route.fulfill({ json: { blocks: ["stone", "stone_bricks"], items: ["diamond", "diamond_sword"], entities: [] } })
    : route.fulfill({ contentType: "image/png", body: png }));
  await page.goto(url);
  const dialog = page.locator(".tour-dialog"), bubble = page.locator(".tour-bubble"), hole = page.locator(".tour-hole");
  await dialog.locator(".primary").waitFor();
  if (shots) await page.screenshot({ path: `${shots}/phone-tour-${width}-prompt.png` });
  await dialog.locator(".primary").tap();
  const before = await snapshot(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const frame = page.frameLocator(".tour-dialog iframe");
  const target = name => frame.locator(`[data-tour="${name}"]`).first();
  assert.equal(await dialog.locator(".tour-chapter").count(), 3);
  assert.ok((await bubble.boundingBox()).width >= width - 32, "the chapter list uses the width of the phone");
  if (shots) await page.screenshot({ path: `${shots}/phone-tour-${width}-chapters.png` });
  for (let c = 0; c < chapters.length; c++) {
    await dialog.locator(".tour-chapter").nth(c).tap();
    for (const id of chapters[c]) {
      const step = page.locator(`[data-step="${id}"]`);
      await page.locator(`[data-step="${id}"][data-stage="practice"]`).waitFor();
      for (let j = 0; j < 9; j++) {
        await page.waitForFunction(() => document.querySelector(".tour-hole[data-active]") || document.querySelector('[data-stage="done"]'));
        if (await page.locator('[data-stage="done"]').count()) break;
        const name = await hole.getAttribute("data-active");
        await page.waitForTimeout(60);
        if (shots) await page.screenshot({ path: `${shots}/phone-tour-${width}-${id}-${j}.png` });
        const box = await hole.boundingBox(), note = await bubble.boundingBox();
        assert.ok(note.y >= 0 && note.y + note.height <= height + 1, id + " note on screen");
        // Big targets may run under the note, their middle may not.
        const middle = box.y + box.height / 2;
        assert.ok(middle < note.y || middle > note.y + note.height, `${id} ${name} hidden by the note`);
        for (const button of await bubble.locator("button:visible").all()) {
          const { width, height } = await button.boundingBox();
          assert.ok(width >= 44 && height >= 44, id + " button size");
        }
        if (name === "pick-minecraft:stone") await target("pick-minecraft:stone_bricks").locator("img").waitFor();
        if (name === "pick-minecraft:diamond") await target("pick-minecraft:diamond_sword").locator("img").waitFor();
        const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        if (id === "p-canvas") {
          if (j === 0) await gesture([{ x: centre.x - 30, y: centre.y }, { x: centre.x + 30, y: centre.y }], [{ x: centre.x - 90, y: centre.y }, { x: centre.x + 90, y: centre.y }]);
          else await gesture([{ x: centre.x + 60, y: centre.y }], [{ x: centre.x - 60, y: centre.y - 30 }]);
        } else if (id === "p-add") {
          const spot = await frame.locator(".quest-map-svg").evaluate(svg => { const p = new DOMPoint(60, 96).matrixTransform(svg.getScreenCTM()); return { x: p.x, y: p.y }; });
          await page.touchscreen.tap(spot.x, spot.y);
          await page.touchscreen.tap(spot.x, spot.y);
        } else if (["quest-title", "resource-search"].includes(name)) await bubble.locator(".tour-instruction button").first().tap();
        else if (name === "amount") await target(name).fill("4");
        else if (name === "book-target") await target(name).selectOption("phone");
        else if (name === "install-0" || name === "install-1" || name === "install-2") await target(name).tap();
        else await page.touchscreen.tap(centre.x, centre.y);
        await page.waitForFunction(old => document.querySelector(".tour-hole").dataset.active !== old || document.querySelector('[data-stage="done"]'), name);
      }
      await page.locator('[data-stage="done"]').waitFor();
      await page.waitForTimeout(150);
      if (shots) await page.screenshot({ path: `${shots}/phone-tour-${width}-${id}-done.png` });
      assert.equal(await page.evaluate(() => document.scrollingElement.scrollTop), 0);
      if (id === "p-canvas") await page.waitForTimeout(600);
      await step.locator(".primary").tap();
    }
    await dialog.locator(".tour-chapter").first().waitFor();
  }
  await dialog.locator(".tour-controls button").first().tap();
  await dialog.waitFor({ state: "detached" });
  assert.equal(await snapshot(page), before);
  await page.reload();
  await page.locator("[data-quest]").first().waitFor();
  await page.waitForTimeout(800);
  assert.equal(await dialog.count(), 0, "asked again");
  assert.deepEqual(problems, []);
  await context.close();
}

/** An iPhone lays its keyboard over the page: only the visual viewport shrinks, and the page slides up under it. */
async function iphone() {
  const { context, page, problems } = await open({ locale: "zh-CN", viewport: { width: 393, height: 660 },
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  await page.addInitScript(() => {
    if (window.parent !== window) return;
    const view = Object.assign(new EventTarget(), { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { value: view });
    window.scrolledBack = 0;
    window.scrollTo = () => { window.scrolledBack++; };
    window.keyboard = (height, offsetTop, width = view.width) => { Object.assign(view, { height, offsetTop, width }); view.dispatchEvent(new Event("resize")); };
  });
  await page.goto(url);
  await page.evaluate(() => window.keyboard(innerHeight, 0, innerWidth));
  assert.match(await page.locator('meta[name="viewport"]').getAttribute("content"), /maximum-scale=1/);
  const dialog = page.locator(".tour-dialog");
  await dialog.locator(".primary").tap();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dialog.locator(".tour-chapter").nth(1).tap();
  await page.locator('[data-step="p-add"][data-stage="practice"]').waitFor();
  await dialog.getByRole("button", { name: "跳过练习", exact: true }).tap();
  await page.locator('[data-step="p-title"][data-stage="practice"]').waitFor();
  await page.locator(".tour-hole[data-active]").waitFor();
  const frame = page.frameLocator(".tour-dialog iframe");
  const field = frame.locator('[data-tour="quest-title"]');
  await field.tap();
  for (const offset of [0, 90]) {
    await page.evaluate(([height, top]) => window.keyboard(height, top), [342, offset]);
    await page.waitForTimeout(900);
    if (shots) await page.screenshot({ path: `${shots}/iphone-${offset}.png` });
    const box = await field.boundingBox(), note = await page.locator(".tour-bubble").boundingBox(), ring = await page.locator(".tour-hole").boundingBox();
    const place = JSON.stringify({ offset, box, note, ring });
    for (const part of [box, note]) assert.ok(part.y >= offset && part.y + part.height <= offset + 342 && part.x >= 0 && part.x + part.width <= 393, place);
    assert.ok(box.y >= note.y + note.height || box.y + box.height <= note.y, place);
    assert.ok(Math.abs(ring.y - box.y) < 3 && Math.abs(ring.height - box.height) < 4, place);
    // The bright hole in the shade sits exactly on the ring.
    const hole = await page.locator(".tour-shade").evaluate(el => el.style.mask.match(/([\d.]+)px ([\d.]+)px \/ /).slice(1).map(Number));
    assert.ok(Math.abs(hole[1] + offset - ring.y) < 2, place + hole);
  }
  assert.ok(await page.evaluate(() => window.scrolledBack) > 0);
  // Dragging the dimmed page moves nothing.
  const stopped = await page.evaluate(() => {
    const event = new Event("touchmove", { bubbles: true, cancelable: true });
    document.querySelector(".tour-shade").dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.ok(stopped);
  await field.fill("Stone");
  await page.locator(".tour-instruction button").last().tap();
  await page.evaluate(() => window.keyboard(660, 24));
  await page.locator('[data-stage="done"]').waitFor();
  await page.waitForTimeout(200);
  if (shots) await page.screenshot({ path: `${shots}/iphone-done.png` });
  assert.equal((await dialog.boundingBox()).y, 0);
  await dialog.locator(".primary").tap();
  // The picker is a window of its own: its search field needs the same room.
  await page.locator('[data-step="p-collect"][data-stage="practice"]').waitFor();
  for (const name of ["toolbar-condition", "entry-collect"]) {
    await page.locator(`.tour-hole[data-active="${name}"]`).waitFor();
    await frame.locator(`[data-tour="${name}"]`).tap();
  }
  await page.locator('.tour-hole[data-active="resource-search"]').waitFor();
  await page.evaluate(() => window.keyboard(342, 0));
  await page.waitForTimeout(900);
  if (shots) await page.screenshot({ path: `${shots}/iphone-search.png` });
  const search = await frame.locator('[data-tour="resource-search"]').boundingBox(), note = await page.locator(".tour-bubble").boundingBox();
  assert.ok(search.y >= 0 && search.y + search.height <= 342 && (search.y >= note.y + note.height || search.y + search.height <= note.y), JSON.stringify([search, note]));
  assert.deepEqual(problems, []);
  await context.close();
}

/** Turning the phone, going back, and a sample that will not load. */
async function trouble() {
  const { context, page, problems } = await open({ locale: "zh-CN", viewport: { width: 412, height: 915 } });
  await page.goto(url);
  const dialog = page.locator(".tour-dialog");
  await dialog.locator(".primary").tap();
  await dialog.locator(".tour-chapter").first().tap();
  await page.locator('[data-stage="practice"]').waitFor();
  await page.setViewportSize({ width: 915, height: 412 });
  await page.locator(".tour-turn").waitFor();
  await page.setViewportSize({ width: 412, height: 915 });
  await page.locator('[data-step="p-page"][data-stage="practice"]').waitFor();
  await page.evaluate(() => history.back());
  await dialog.getByText("要退出引导吗？").waitFor();
  await dialog.getByRole("button", { name: "继续", exact: true }).tap();
  await page.locator('[data-step="p-page"]').waitFor();
  await page.evaluate(() => history.back());
  await dialog.getByRole("button", { name: "退出", exact: true }).tap();
  await dialog.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => !!history.state?.btbTour), false);
  await page.route("**/tour/demo-phone.json", route => route.abort());
  await page.locator(".main-menu > summary").tap();
  await page.getByRole("button", { name: "新手引导", exact: true }).tap();
  await dialog.locator(".tour-chapter").first().tap();
  await dialog.getByText("示例加载失败").waitFor();
  await page.unroute("**/tour/demo-phone.json");
  await dialog.getByRole("button", { name: "重试", exact: true }).tap();
  await page.locator('[data-stage="practice"]').waitFor();
  // Every demonstration at normal speed, with the later steps standing on their own after skipped practice.
  await dialog.locator(".tour-leave").tap();
  await dialog.getByRole("button", { name: "返回章节", exact: true }).tap();
  const skip = () => dialog.getByRole("button", { name: "跳过练习", exact: true }).tap();
  for (let c = 0; c < chapters.length; c++) {
    await dialog.locator(".tour-chapter").nth(c).tap();
    for (const id of chapters[c]) {
      if (id === "p-canvas") {
        await page.waitForFunction(() => [...document.querySelectorAll(".tour-cursor")].every(dot => !dot.hidden));
        if (shots) await page.screenshot({ path: `${shots}/phone-tour-pinch.png` });
      }
      await page.locator(`[data-step="${id}"][data-stage="practice"]`).waitFor({ timeout: 60000 });
      await page.locator(".tour-hole[data-active]").waitFor();
      if (id === "p-title") {
        // The keyboard takes the lower half: the field and the note both stay in view.
        const field = page.frameLocator(".tour-dialog iframe").locator('[data-tour="quest-title"]');
        await field.tap();
        await page.setViewportSize({ width: 412, height: 500 });
        await page.waitForTimeout(700);
        if (shots) await page.screenshot({ path: `${shots}/phone-tour-keyboard.png` });
        const box = await field.boundingBox(), note = await page.locator(".tour-bubble").boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= 500, JSON.stringify(box));
        assert.ok(note.y >= 0 && note.y + note.height <= 500, JSON.stringify(note));
        assert.ok(box.y >= note.y + note.height || box.y + box.height <= note.y, JSON.stringify([box, note]));
        await page.setViewportSize({ width: 412, height: 915 });
      }
      await skip();
    }
    await dialog.locator(".tour-chapter").first().waitFor();
  }
  assert.deepEqual(problems.filter(text => !text.startsWith("Tour")), []);
  assert.equal(problems.filter(text => text.startsWith("Tour")).length, 1, problems.join());
  await context.close();
  // People who already use the editor on their phone find the tour in the menu, without a question.
  const old = await open({ locale: "zh-CN", viewport: { width: 412, height: 915 } });
  await old.page.addInitScript(() => localStorage.setItem("tzgq.phonePanel", "overview"));
  await old.page.goto(url);
  await old.page.locator("[data-quest]").first().waitFor();
  await old.page.waitForTimeout(800);
  assert.equal(await old.page.locator(".tour-dialog").count(), 0);
  await old.context.close();
}

try {
  await iphone();
  await trouble();
  await walk({ width: 412, height: 915, locale: "zh-CN" });
  await walk({ width: 360, height: 740, locale: "en-US" });
  console.log("phone tour ok");
} catch (error) {
  console.log(current?.problems, await current?.page.locator(".tour-bubble").textContent().catch(() => ""));
  if (shots) await current?.page.screenshot({ path: `${shots}/phone-tour-failed.png` });
  throw error;
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
