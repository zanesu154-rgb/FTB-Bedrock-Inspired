import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { encode } from "fast-png";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const root = "http://127.0.0.1:" + server.httpServer.address().port + base;
const errors = [];
let browser;

async function editor(touch) {
  const page = await browser.newPage({
    locale: "zh-CN",
    viewport: touch ? { width: 360, height: 780 } : { width: 1440, height: 960 },
    isMobile: touch,
    hasTouch: touch,
  });
  page.setDefaultTimeout(15000);
  page.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(page);
  const menu = page.locator(touch ? ".compact-menu" : ".file-menu");
  const panel = page.locator(".book-item-panel");
  const dialog = page.locator("dialog[open]").filter({ has: panel });
  const press = locator => touch ? locator.tap() : locator.click();
  async function open() {
    await press(menu.locator("summary").first());
    await press(menu.locator("[data-book-item-open]"));
    await panel.waitFor();
  }
  async function save() {
    await press(dialog.locator(".modal-action"));
    await panel.waitFor({ state: "hidden" });
  }
  async function backup() {
    await press(menu.locator("summary").first());
    const download = page.waitForEvent("download");
    await press(menu.locator('[data-tour="backup-export"]'));
    return JSON.parse(await readFile(await (await download).path(), "utf8"));
  }
  async function pick(slot, id) {
    await press(panel.locator(`[data-book-slot="${slot}"]`));
    await page.locator('[data-tour="resource-search"]').fill(id);
    await press(page.locator(`[data-tour="pick-${id}"]`));
    await press(page.locator('[data-tour="resource-confirm"]'));
    await page.locator('[data-tour="resource-search"]').waitFor({ state: "hidden" });
  }
  return { page, panel, open, save, backup, pick };
}

try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const desktop = await editor(false);
  const { page, panel } = desktop;
  await page.goto(root);
  await desktop.open();
  assert.equal(await panel.locator("[data-book-recipe]").inputValue(), "shapeless");
  assert.ok(await panel.locator("[data-book-starter]").isChecked());
  await panel.locator("[data-book-name=zh_CN]").fill("字".repeat(49));
  await page.getByRole("alert").filter({ hasText: "48" }).waitFor();
  assert.ok(await page.locator("dialog[open] .modal-action").isDisabled());
  await panel.locator("[data-book-name=zh_CN]").fill("星辰手册");
  await panel.locator(".book-item-preview").getByText("星辰手册", { exact: true }).waitFor();
  await panel.locator("details").filter({ has: page.locator("[data-book-name=en_US]") }).locator("summary").click();
  assert.equal(await panel.locator("[data-book-name]").count(), 8);
  await panel.locator("[data-book-name=en_US]").fill("Star guide");
  await panel.locator("[data-book-glint]").check();
  await panel.locator(".book-item-preview [data-glint=true]").waitFor();
  await panel.locator("[data-book-icon]").click();
  await page.locator('[data-tour="icon-search"]').fill("minecraft:diamond");
  await page.locator('.icon-grid [title="minecraft:diamond"]').click();
  await panel.locator("[data-book-recipe]").selectOption("shaped");
  assert.equal(await panel.locator("[data-book-slot]").count(), 9);
  await desktop.pick(4, "minecraft:stone");
  await panel.locator("[data-book-clear]").click();
  await desktop.pick(8, "minecraft:diamond");
  await panel.locator("[data-book-data]").fill("1");
  await panel.locator("[data-book-unlock]").selectOption("always");
  await panel.locator("[data-book-pack]").selectOption("book");
  await desktop.save();
  const book = (await desktop.backup()).config.bookItem;
  assert.deepEqual(book.name, { zh_CN: "星辰手册", en_US: "Star guide" });
  assert.equal(book.glint, true);
  assert.equal(book.icon, "minecraft:diamond");
  assert.equal(book.recipe.kind, "shaped");
  assert.equal(book.recipe.pattern.length, 9);
  assert.equal(book.recipe.pattern[4], null);
  assert.deepEqual(book.recipe.pattern[8], { itemId: "minecraft:diamond", data: 1 });
  assert.equal(book.unlock.kind, "always");
  assert.equal(book.packIcon.kind, "book");

  await desktop.open();
  const cover = await readFile("public/skin/vanilla/emerald.png");
  const badge = Buffer.from(encode({ width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(255) }));
  async function upload(kind, buffer) {
    await panel.locator(`[data-book-upload="${kind}"]`).setInputFiles({
      name: kind + ".png", mimeType: "image/png", buffer,
    });
  }
  await upload("book", cover);
  await panel.locator('.book-item-cover img[src^="blob:"]').waitFor();
  await panel.locator("[data-book-pack]").selectOption("upload");
  await upload("pack", cover);
  await page.getByRole("alert").filter({ hasText: "64–512" }).waitFor();
  await upload("pack", badge);
  await panel.locator('.book-pack-icon[src^="blob:"]').waitFor();
  await desktop.save();
  const backup = await desktop.backup();
  const uploaded = backup.config.bookItem;
  assert.equal(uploaded.packIcon.kind, "upload");

  // A fresh mobile context gets the project only from the public template endpoints.
  const mobile = await editor(true);
  const phone = mobile.page;
  const item = {
    id: "star", type: "template", title: "Star template", author: "Tester", language: "zh_CN",
    description: "Custom quest book", license: "CC0", approvedAt: "2026-01-01", requiredAddons: [],
    hasScripts: false, screenshots: [], downloads: { backup: "https://pages.test/community/templates/star.json" },
  };
  await phone.route("**/community/index.json", route => route.fulfill({ json: { version: 1, items: [item] } }));
  await phone.route(item.downloads.backup, route => route.fulfill({ json: backup }));
  await phone.route("**/api/items/star/use", route => route.fulfill({ json: { ok: true } }));
  await phone.goto(root + "?template=star");
  await phone.locator("dialog[open] .modal-action").tap();
  await phone.waitForURL(root);
  const restored = await mobile.backup();
  assert.deepEqual(restored.config.bookItem, uploaded);
  for (const [id, bytes] of [[uploaded.icon, cover], [uploaded.packIcon.asset, badge]]) {
    assert.equal(restored.blobs.find(row => row.logicalId === id)?.base64, bytes.toString("base64"));
  }
  await mobile.open();
  await mobile.panel.locator(".book-item-preview").getByText("星辰手册", { exact: true }).waitFor();
  const slots = mobile.panel.locator("[data-book-slot]");
  assert.equal(await slots.count(), 9);
  assert.ok(await mobile.panel.evaluate(el => {
    const body = el.closest(".modal-body");
    return body.scrollWidth <= body.clientWidth + 1;
  }));
  await mobile.pick(7, "minecraft:emerald");
  await mobile.panel.locator("[data-book-recipe]").selectOption("none");
  await mobile.panel.locator("[data-book-starter]").tap();
  await mobile.panel.getByText(/只能用命令/).waitFor();
  await mobile.save();
  assert.equal((await mobile.backup()).config.bookItem.recipe.kind, "none");
  assert.deepEqual(errors, []);
  console.log("Quest book panel, template uploads and mobile editing passed.");
} finally {
  await browser?.close();
  await server.close();
}
