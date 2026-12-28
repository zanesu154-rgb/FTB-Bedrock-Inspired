import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The completion toast in the properties (docs/spec/toast-editing.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const node = page.locator('[data-quest="ready"] svg').first();
  await node.waitFor();
  await node.click();
  const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/toast-${name}.png` }); };
  const section = page.locator("details[data-toast]");
  await section.locator(":scope > summary").click();
  const part = name => section.locator(`[data-part="${name}"]`);
  const row = name => section.locator(`[data-color="toast.${name}"]`);
  const options = section.locator(".toast-options");
  const text = name => part(name).innerText();
  const colorOf = name => part(name).evaluate(element => getComputedStyle(element).color);
  const title = await text("name");
  assert.equal(await text("heading"), "任务完成");
  assert.equal(await colorOf("heading"), "rgb(255, 230, 77)");
  assert.equal(await options.count(), 0);

  // The picture stands where the game puts it: 160 x 32 units.
  const place = await section.locator("[data-toast-preview]").evaluate(box => {
    const outer = box.getBoundingClientRect(), unit = outer.width / 160;
    return [...box.querySelectorAll(".toast-line")].map(element => {
      const inner = element.getBoundingClientRect();
      return [inner.left - outer.left, inner.top - outer.top, inner.width, inner.height].map(value => Math.round(value / unit));
    }).concat([[Math.round(outer.height / unit)]]);
  });
  assert.deepEqual(place, [[32, 5, 120, 10], [32, 17, 120, 10], [32]]);

  // The first line: a mark under the text, a text of this quest and a colour of the book.
  await part("heading").click();
  assert.equal(await part("heading").getAttribute("aria-expanded"), "true");
  assert.equal(await part("heading").evaluate(element => getComputedStyle(element.firstElementChild, "::after").height), "2px");
  const input = options.getByRole("textbox", { name: "第一行", exact: true });
  assert.equal(await input.getAttribute("placeholder"), "任务完成");
  await input.fill("干得好");
  await page.waitForFunction(() => document.querySelector('[data-part="heading"]').innerText === "干得好");
  await shot("heading");
  await row("heading").locator("input[type=text]").fill("#66ccff");
  await row("heading").locator("input[type=text]").press("Enter");
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-part="heading"]')).color === "rgb(102, 204, 255)");

  // Only one is open at a time; the same place or a click elsewhere closes it. A text being typed is kept.
  await part("name").click();
  assert.equal(await options.getAttribute("data-open"), "name");
  await options.getByRole("textbox", { name: "第二行", exact: true }).fill("一把剑");
  await section.locator(".quest-options-title").click();
  await options.waitFor({ state: "detached" });
  await page.waitForFunction(() => document.querySelector('[data-part="name"]').innerText === "一把剑");
  await part("frame").click({ position: { x: 4, y: 4 } });
  assert.equal(await options.getAttribute("data-open"), "frame");

  // While the picker moves, only the picture follows. One pick is one step to undo.
  const fill = () => section.locator("[data-toast-preview]").getAttribute("data-background");
  const drag = await row("background").locator("input[type=color]").evaluate(async input => {
    input.focus();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (const value of ["#401020", "#402030", "#403040"]) {
      set.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    const picture = document.querySelector("[data-toast-preview]").dataset.background;
    const saved = !input.parentElement.querySelector("button").disabled;
    await new Promise(resolve => setTimeout(resolve, 400));
    const savedAfter = !input.parentElement.querySelector("button").disabled;
    set.call(input, "#0000ff"); input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return { picture, saved, savedAfter };
  });
  assert.deepEqual(drag, { picture: "#403040", saved: false, savedAfter: true });
  await page.waitForFunction(() => document.querySelector("[data-toast-preview]").dataset.background === "#0000FF");
  await shot("frame");
  await page.locator("body").click({ position: { x: 700, y: 60 } });
  await options.waitFor({ state: "detached" });
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => document.querySelector("[data-toast-preview]").dataset.background === "#212121");
  assert.equal(await fill(), "#212121");

  // Keyboard order: first line, second line, frame.
  await part("heading").focus();
  const order = [];
  for (let i = 0; i < 3; i++) { order.push(await page.evaluate(() => document.activeElement.dataset.part)); await page.keyboard.press("Tab"); }
  assert.deepEqual(order, ["heading", "name", "frame"]);

  // The toasts of other packs have no picture.
  const style = section.getByRole("combobox", { name: "弹窗样式" });
  await style.selectOption("wupo");
  assert.equal(await section.locator("[data-toast-preview]").count(), 0);
  assert.equal(await section.getByRole("textbox", { name: "第一行", exact: true }).inputValue(), "干得好");
  await shot("wupo");
  await style.selectOption("ba");
  assert.equal(await section.getByRole("textbox", { name: "第一行", exact: true }).count(), 0);
  assert.equal(await section.getByRole("textbox", { name: "第二行", exact: true }).inputValue(), "一把剑");
  await style.selectOption("auto");
  assert.equal(await text("heading"), "干得好");

  // Another quest keeps the default lines in the colours of the book.
  await page.locator("[data-quest]:not([data-quest=ready]) svg").first().click();
  if (!await section.evaluate(element => element.open)) await section.locator(":scope > summary").click();
  await page.waitForFunction(() => document.querySelector('[data-part="heading"]')?.innerText === "任务完成");
  assert.notEqual(await text("name"), title);
  assert.equal(await colorOf("heading"), "rgb(102, 204, 255)");

  // Several quests: a shape is changed directly and the sizes stay (docs/spec/bounty-toast.md §4).
  const frame = id => page.locator(`[data-quest="${id}"]`).first().boundingBox();
  await node.click();
  await page.locator('[data-quest="supplies"] svg').first().click({ modifiers: ["Shift"] });
  const shapes = page.locator(".multi-shape .shape-picker button");
  const size = (await frame("supplies")).width;
  await shapes.nth(2).click();
  assert.deepEqual(await shapes.evaluateAll(list => list.map(button => button.getAttribute("aria-pressed"))), ["false", "false", "true"]);
  assert.ok(Math.abs((await frame("supplies")).width - size) < 1);
  await shot("shapes");

  // A bounty has two toasts, each with its own lines, in the colours of the book.
  await page.locator("#tree-panel").getByRole("button", { name: "悬赏榜", exact: true }).click();
  await page.getByRole("button", { name: "启用悬赏榜" }).click();
  await page.locator(".bounty-editor .bounty-cards button").first().click();
  await section.locator(":scope > summary").click();
  assert.equal(await text("heading"), "悬赏完成");
  assert.equal(await colorOf("heading"), "rgb(102, 204, 255)");
  await section.getByRole("button", { name: "悬赏失败时" }).click();
  assert.equal(await text("heading"), "悬赏失败");
  await part("heading").click();
  await options.getByRole("textbox", { name: "第一行", exact: true }).fill("让它跑了");
  await page.waitForFunction(() => document.querySelector('[data-part="heading"]').innerText === "让它跑了");
  await shot("bounty");
  await section.getByRole("button", { name: "悬赏完成时" }).click();
  assert.equal(await text("heading"), "悬赏完成");
  await section.locator(":scope > summary", { hasText: "让它跑了" }).waitFor();
  // Bounties keep this toast next to BedrockAdvancements.
  await section.getByRole("combobox", { name: "弹窗样式" }).selectOption("ba");
  assert.equal(await section.locator("[data-toast-preview]").count(), 1);
  await section.getByRole("combobox", { name: "弹窗样式" }).selectOption("wupo");
  assert.equal(await section.getByRole("textbox").count(), 2);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
