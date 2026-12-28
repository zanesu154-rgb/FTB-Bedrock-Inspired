import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// A block behind the quests: choosing, brightness, undo and the other skins (docs/spec/block-backdrop.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const stone = await readFile("src/editor/resource-art/blocks/cobblestone.png");
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let broken = false;
  // The pictures exist only on the published site.
  await page.route("**/editor-art/backdrop/**", async route => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split("/backdrop/")[1]);
    if (broken) return route.fulfill({ status: 404, body: "" });
    const file = process.env.BLOCK_ART && await readFile(`${process.env.BLOCK_ART}/${name}`).catch(() => undefined);
    return route.fulfill({ contentType: "image/png", body: file || stone });
  });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const shot = async name => { if (process.env.BOARD_SHOTS) { await page.mouse.move(2, 2); await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.BOARD_SHOTS}/backdrop-${name}.png` }); } };
  await page.getByRole("button", { name: "外观", exact: true }).click();
  const card = page.locator("[data-backdrop]"), shell = page.locator(".package-viewport:not([inert]) .package-shell");
  const shade = shell.locator('[data-ui-control="canvas_shade"]');
  /** Which picture the canvas shows, how bright and how solid. */
  const canvas = () => shade.first().evaluate(node => {
    const image = node.querySelector("image"), matrix = node.querySelector("feColorMatrix"), tile = node.querySelector("pattern");
    return { block: image?.getAttribute("href")?.split("/backdrop/")[1] ?? null, light: matrix ? Number(matrix.getAttribute("values").trim().split(/\s+/)[0]) : null,
      tile: tile && Number(tile.getAttribute("width")), opacity: Number(getComputedStyle(node).opacity) };
  });
  const becomes = async (expected, message) => {
    const until = Date.now() + 12000;
    for (;;) {
      const now = await canvas().catch(() => undefined);
      if (now && Object.entries(expected).every(([key, value]) => typeof value === "number" ? Math.abs(now[key] - value) < 0.001 : now[key] === value)) return;
      if (Date.now() > until) assert.deepEqual(now, expected, message);
      await page.waitForTimeout(50);
    }
  };
  const pick = async (search, block) => {
    await card.getByRole("button", { name: "选择…" }).click();
    const dialog = page.getByRole("dialog", { name: "方块底图" });
    await shot("picker");
    await dialog.getByRole("textbox").fill(search);
    await dialog.locator(`[data-block="${block}"]`).waitFor();
    await dialog.locator(`[data-block="${block}"]`).click();
    await dialog.waitFor({ state: "detached" });
  };
  await becomes({ block: null, opacity: 0.8 });
  await pick("石砖", "stonebrick");
  await becomes({ block: "stonebrick.png", light: 0.4, tile: 32, opacity: 1 }, "chosen");
  assert.match(await card.innerText(), /石砖/);
  await shot("default");

  // The picture follows the slider, and a whole drag is one step to undo.
  const slider = page.locator("[data-brightness]"), box = await slider.boundingBox();
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 5 });
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 });
  await becomes({ light: 1 }, "while dragging");
  await page.mouse.up();
  await becomes({ light: 1 }, "released");
  await page.getByRole("button", { name: "撤销", exact: true }).first().click();
  await becomes({ light: 0.4, block: "stonebrick.png" }, "undone");

  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await shell.locator('[data-preview-quest="ready"]').waitFor();
  await becomes({ block: "stonebrick.png", light: 0.4, tile: 32, opacity: 1 }, "player");
  await shot("player");
  await page.getByRole("button", { name: "编辑", exact: true }).first().click();

  // Blueprint: no drafting lines, and solid instead of its usual 15%.
  const skin = page.getByRole("combobox", { name: "皮肤", exact: true });
  await skin.selectOption("blueprint");
  await becomes({ block: "stonebrick.png", opacity: 1 }, "blueprint");
  assert.equal(await shell.locator('[data-ui-control="canvas_grid"]').count(), 0);
  assert.equal(await page.locator("[data-glass]").inputValue(), "0");
  await shot("blueprint");
  for (const other of ["btb", "journal"]) {
    await skin.selectOption(other);
    await card.waitFor({ state: "detached" });
  }
  await skin.selectOption("blueprint");
  await becomes({ block: "stonebrick.png" }, "kept");

  // A picture that does not load leaves the skin's own canvas.
  broken = true;
  await pick("泥土", "dirt");
  await becomes({ block: null }, "missing picture");
  await card.getByRole("button", { name: "移除" }).click();
  await becomes({ block: null, opacity: 0.85 }, "removed");
  await shell.locator('[data-ui-control="canvas_grid"]').waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
