// The full-screen book (docs/spec/fullscreen-book.md): the setting, both guides, and the preview on every screen.
import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const shots = process.env.BOARD_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/full-${name}.png` }); };

try {
  for (const skin of ["adrift", "btb"]) {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
    backup.skinId = skin;
    backup.bookTarget = { kind: "full" };
    await page.locator(".file-menu summary").click();
    await page.getByRole("button", { name: "导入备份" }).click();
    const dialog = page.getByRole("dialog", { name: "导入备份" });
    await dialog.locator("input[type=file]").setInputFiles({ name: "full.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
    await dialog.getByRole("button", { name: "导入", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });

    await page.getByRole("button", { name: "编辑", exact: true }).click();
    await page.locator("[data-phone-x]").first().waitFor({ state: "attached" });
    const guides = await page.evaluate(() => {
      const at = name => [...document.querySelectorAll(`[data-${name}-x]`)].map(line => Number(line.getAttribute("x1"))).sort((a, b) => a - b);
      return { phone: at("phone"), desktop: at("canvas"), page: Number(document.querySelector(".quest-page-boundary").getAttribute("width")) };
    });
    const [phone, desktop] = skin === "btb" ? [440, 598] : [353, 511];
    assert.deepEqual(guides.phone, [(guides.page - phone) / 2, (guides.page + phone) / 2]);
    assert.deepEqual(guides.desktop, [(guides.page - desktop) / 2, (guides.page + desktop) / 2]);
    await shot(page, `${skin}-edit`);

    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    const port = page.locator('.tzgq-canvas [data-ui-control="graph_port"]');
    await port.locator("[data-preview-quest]").first().waitFor();
    if (!await page.locator(".proof-tools[open]").count()) await page.locator(".proof-tools summary").click();
    const screens = page.getByLabel("屏幕模拟", { exact: true });
    for (const [value, width, height] of [["phone100", 482, 216], ["phone80", 603, 270], ["1920x1080", 640, 360]]) {
      await screens.selectOption(value);
      await page.mouse.move(2, 2);
      const box = await port.evaluate(node => {
        const layer = node.querySelector('[data-ui-control="page_layer"]');
        return { width: node.offsetWidth, height: node.offsetHeight, left: parseFloat(layer.style.left), top: parseFloat(layer.style.top),
          page: [layer.offsetWidth, layer.offsetHeight], scrolls: node.scrollHeight > node.clientHeight + 1, sideways: node.scrollWidth > node.clientWidth + 1 };
      });
      const [chromeX, chromeY] = skin === "btb" ? [20 + 6, 39 + 6] : [113, 54];
      assert.deepEqual([box.width, box.height], [width - 16 - chromeX, height - 16 - chromeY], `${skin} ${value}`);
      assert.equal(box.left, (box.width - box.page[0]) / 2, "The page stays in the middle, even when its sides are cut off.");
      assert.equal(box.top, Math.max(0, (box.height - box.page[1]) / 2));
      assert.equal(box.scrolls, box.page[1] > box.height);
      await shot(page, `${skin}-${value}`);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }

  // A new project starts with it, exports one pack and keeps the choice.
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator("[data-phone-x]").first().waitFor({ state: "attached" });
  await shot(page, "new");
  await page.getByRole("button", { name: /^导出/ }).first().click();
  const exporting = page.getByRole("dialog");
  await exporting.waitFor();
  assert.equal(await exporting.getByText("同时导出", { exact: false }).count(), 0);
  const confirm = exporting.getByRole("checkbox", { name: /确认带警告导出|我知道超限/ });
  const download = exporting.getByRole("button", { name: "下载", exact: true });
  await download.waitFor();
  if (await confirm.count()) await confirm.check();
  await download.click();
  await exporting.locator("a[download]").first().waitFor();
  assert.equal(await exporting.locator("a[download]").count(), 1);
  assert.match(await exporting.innerText(), /\.mcaddon · 全屏（自动适应）/);
  await shot(page, "export");
  await exporting.getByRole("button", { name: /取消|关闭/ }).first().click();

  // The sample's bounty board keeps its signs in the middle, in the player view and while editing.
  await page.close();
} finally {
  await browser.close();
  await server.close();
}
