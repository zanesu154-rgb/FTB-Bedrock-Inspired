import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
const executablePath = process.env.CHROMIUM_PATH || "/usr/bin/chromium";
let browser;
try {
  browser = await chromium.launch({ executablePath });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  await skipStartupDialogs(page);
  await page.goto(url);
  const svg = page.locator(".quest-map-svg");
  const west = svg.locator('[data-page-resize="3"]');
  await west.waitFor();
  await page.waitForTimeout(1500);
  const read = () => svg.evaluate(node => {
    const matrix = node.getScreenCTM();
    const number = (element, name) => Number(element.getAttribute(name));
    const boundary = node.querySelector(".quest-page-boundary");
    const lines = [...node.querySelectorAll("[data-canvas-x]")].map(line => number(line, "x1")).sort((a, b) => a - b);
    const hatch = [...node.querySelectorAll('[data-page-warnings] > rect')].map(rect => ({
      x: number(rect, "x"), y: number(rect, "y"), right: number(rect, "x") + number(rect, "width"), top: number(rect, "y"),
    }));
    const screen = x => x * matrix.a + matrix.e;
    return {
      quests: [...node.querySelectorAll("[data-quest]")].map(quest => { const box = quest.getBoundingClientRect(); return [quest.dataset.quest, box.left, box.top]; }),
      art: [...node.querySelectorAll(".exported-page-layer")].map(layer => { const box = layer.getBoundingClientRect(); return [box.left, box.top]; }),
      left: screen(number(boundary, "x")), width: number(boundary, "width"), page: number(boundary, "x"),
      lines, hatch, phone: [...node.querySelectorAll("[data-phone-x]")].map(line => number(line, "x1")),
    };
  });
  const still = (before, after, message) => {
    for (const [index, [id, x, y]] of before.quests.entries()) {
      assert.equal(after.quests[index][0], id);
      assert.ok(Math.abs(after.quests[index][1] - x) <= 1.5 && Math.abs(after.quests[index][2] - y) <= 1.5,
        `${message}: ${JSON.stringify({ id, x, y, now: after.quests[index] })}`);
    }
  };
  const hatched = state => {
    // The hatch starts at the computer's lines on both sides, not at the page's own edge.
    assert.ok(state.hatch.some(rect => Math.abs(rect.right - state.lines[0]) < 0.01), JSON.stringify(state));
    assert.ok(state.hatch.some(rect => Math.abs(rect.x - state.lines[1]) < 0.01), JSON.stringify(state));
    const middle = state.page + state.width / 2;
    assert.ok(Math.abs(state.lines[0] + state.lines[1] - 2 * middle) < 0.01 && Math.abs(state.phone[0] + state.phone[1] - 2 * middle) < 0.01, "lines stay around the page");
  };
  const grab = async () => {
    const box = await west.boundingBox();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    return at;
  };
  const initial = await read();
  hatched(initial);
  // Dragging the left edge out and back moves only the edge, before and after the release.
  for (const distance of [-60, 30]) {
    const before = await read();
    const at = await grab();
    await page.mouse.move(at.x + distance, at.y, { steps: 6 });
    const held = await read();
    still(before, held, "while dragging");
    assert.deepEqual(held.art, before.art, "the exported artwork stays");
    assert.ok(Math.abs(held.left - before.left - distance) < 4, JSON.stringify([held.left, before.left, distance]));
    hatched(held);
    await page.mouse.up();
    for (const wait of [0, 1500]) {
      await page.waitForTimeout(wait);
      const after = await read();
      still(before, after, "after the release");
      assert.ok(Math.abs(after.left - held.left) <= 1.5, "the edge stays where it was dropped");
      hatched(after);
    }
  }
  // Switching to another window ends the drag without changing the page.
  for (const lose of [() => page.evaluate(() => window.dispatchEvent(new Event("blur")))]) {
    const before = await read();
    const at = await grab();
    await page.mouse.move(at.x - 50, at.y, { steps: 4 });
    assert.notEqual((await read()).width, before.width);
    await lose();
    await page.waitForTimeout(100);
    await page.mouse.move(at.x - 80, at.y, { steps: 2 });
    const after = await read();
    assert.equal(after.width, before.width);
    still(before, after, "after losing the window");
    await page.mouse.up();
    assert.equal((await read()).width, before.width);
  }
  await browser.close();

  // A display scale of 150% as set in the system. Emulated ratios do not round pictures the same way.
  browser = await chromium.launch({ executablePath, args: ["--force-device-scale-factor=1.5", "--window-size=1500,900"] });
  const scaled = await (await browser.newContext({ locale: "zh-CN", viewport: null })).newPage();
  await skipStartupDialogs(scaled);
  await scaled.goto(url);
  await scaled.locator(".package-shell").waitFor();
  assert.equal(await scaled.evaluate(() => devicePixelRatio), 1.5);
  await scaled.getByRole("button", { name: "外观", exact: true }).click();
  await scaled.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("journal");
  await scaled.locator('.graph-embedded [data-quest="supplies"]').dblclick();
  const book = scaled.locator(".journal-book");
  await book.locator('[data-journal-quest="supplies"][aria-pressed="true"]').waitFor();
  assert.ok(Math.abs(await book.evaluate(element => Number(getComputedStyle(element).zoom) * devicePixelRatio) - 1) < 0.01, "one layout pixel per unit");
  // The list ends each chapter with a row that adds a quest and opens it.
  const rows = book.locator("[data-journal-quest]");
  const count = await rows.count();
  await book.locator("[data-journal-add]").first().click();
  await book.locator('[data-journal-quest][aria-pressed="true"]').filter({ hasText: "任务" }).waitFor();
  assert.equal(await rows.count(), count + 1);
  const added = await book.locator('[data-journal-quest][aria-pressed="true"]').getAttribute("data-journal-quest");
  await book.locator(`[data-journal-detail="${added}"]`).waitFor();
  await scaled.getByRole("button", { name: "撤销", exact: true }).click();
  await scaled.locator(`[data-journal-quest="${added}"]`).waitFor({ state: "detached" });
  await scaled.getByRole("button", { name: "玩家视角", exact: true }).click();
  await book.locator(".journal-buttons").waitFor();
  assert.equal(await book.locator("[data-journal-add]").count(), 0);
} finally {
  await browser?.close();
  await server.close();
}
