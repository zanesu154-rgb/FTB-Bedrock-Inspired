import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The colours of lines and texts (docs/spec/book-colors.md).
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
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/colors-${name}.png` }); };
  const shell = page.locator(".package-viewport:not([inert]) .package-shell");
  await page.getByRole("button", { name: "外观", exact: true }).click();
  const card = page.locator("[data-book-colors]");
  assert.equal(await card.evaluate(node => node.open), false, "The card starts closed");
  await card.locator("summary").click();
  const row = name => card.locator(`[data-color="${name}"]`);
  const type = async (name, value) => { const input = row(name).locator("input[type=text]"); await input.fill(value); await input.press("Enter"); };
  /** Steps of the picker, then its closing. */
  const pick = (name, ...values) => row(name).locator("input[type=color]").evaluate((input, values) => {
    input.focus();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (const value of values) { set.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); }
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, values);
  const value = name => row(name).locator("input[type=text]").inputValue();
  const color = async (name, wanted) => {
    await page.waitForFunction(([name, wanted]) => [...document.querySelectorAll(`.package-viewport:not([inert]) [data-ui-control="${name}"]`)]
      .some(node => getComputedStyle(node).color === wanted), [name, wanted]);
  };

  // A pasted value without # counts; anything else goes back.
  await type("text.campaign", "ffd54f");
  assert.equal(await value("text.campaign"), "#FFD54F");
  await color("campaign", "rgb(255, 213, 79)");
  await type("text.campaign", "yellow");
  assert.equal(await value("text.campaign"), "#FFD54F");

  // All steps of one pick are one step to undo.
  await pick("text.chapter", "#111111", "#222222", "#4dd0e1");
  assert.equal(await value("text.chapter"), "#4DD0E1");
  await pick("text.chapter", "#ff6e6e");
  assert.equal(await value("text.chapter"), "#FF6E6E");
  await page.keyboard.press("Escape");
  await page.locator("body").click({ position: { x: 700, y: 60 } });
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(200);
  assert.equal(await value("text.chapter"), "#4DD0E1");
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(200);
  assert.equal(await value("text.chapter"), "#FFFFFF");
  assert.equal(await value("text.campaign"), "#FFD54F");

  // A text close to its background is pointed out.
  await type("text.quest", "#C0C0C0");
  await row("text.quest").getByRole("status").waitFor();
  await type("text.quest", "#8B0000");
  await row("text.quest").getByRole("status").waitFor({ state: "detached" });

  await type("edges.locked", "#4FC3F7");
  await type("edges.outgoing", "#B388FF");
  await type("text.description", "#B9E6C9");
  await type("text.goals", "#FFFF00");
  await page.waitForTimeout(1200);
  await shot("edit");
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  const quest = shell.locator('[data-preview-quest="ready"]');
  await quest.waitFor();
  await page.waitForTimeout(800);
  /** Colours of the opaque pixels of a line. */
  const line = await shell.locator('[data-ui-control="edge_0"] image').first().evaluate(async node => {
    const image = new Image(); image.src = node.getAttribute("href"); await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }), context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height), seen = new Set();
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 255) seen.add([data[i], data[i + 1], data[i + 2]].join());
    return [...seen];
  });
  assert.ok(line.includes("79,195,247"));
  await quest.hover();
  await page.waitForTimeout(300);
  await shot("player");
  await quest.click();
  await color("heading", "rgb(139, 0, 0)");
  await color("description", "rgb(185, 230, 201)");
  await color("goals", "rgb(255, 255, 0)");
  await shot("detail");
  await shell.locator('[data-ui-control="body"]').getByRole("button", { name: "返回", exact: true }).click();

  // Blueprint has no page title. The journal keeps the colours for the other skins.
  const skin = page.getByRole("combobox", { name: "皮肤", exact: true });
  assert.equal(await row("text.page").count(), 1);
  await skin.selectOption("blueprint");
  await row("text.page").waitFor({ state: "detached" });
  assert.equal(await value("text.campaign"), "#FFD54F");
  await skin.selectOption("journal");
  await card.waitFor({ state: "detached" });
  await skin.selectOption("btb");
  await card.locator("summary").click();
  assert.equal(await value("text.campaign"), "#FFD54F");
  await row("text.campaign").getByRole("button").click();
  assert.equal(await value("text.campaign"), "#FFFFFF");
  await card.getByRole("button", { name: "全部恢复默认" }).click();
  assert.equal(await value("edges.locked"), "#615C6E");
  assert.equal(await card.getByRole("button", { name: "全部恢复默认" }).isDisabled(), true);
  assert.deepEqual(errors, []);
} finally { await browser.close(); await server.close(); }
