import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The editor of guide books (docs/spec/guide-book.md §4).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
  await skipStartupDialogs(page);
  const origin = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
  await page.goto(origin);
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/guide-${name}.png` }); };
  const dialog = page.locator("dialog[open]").last();
  const create = async () => {
    await page.locator(".main-menu > summary").click();
    await page.locator('[data-tour="new-project"]').click();
  };

  // Not offered before the release.
  await create();
  assert.equal(await dialog.locator('option[value="guide"]').count(), 0);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await page.goto(origin + "?guide");
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  await create();
  await dialog.locator("select").first().selectOption("guide");
  await dialog.getByRole("button", { name: "新建", exact: true }).click();
  const book = page.locator('[data-guide-place]'), tree = page.locator(".guide-tree"), settings = page.locator(".guide-settings");
  await book.waitFor();

  // Texts are written on the page itself.
  const write = async (target, text, key) => {
    await target.click();
    await book.locator("textarea").fill(text);
    if (key) await page.keyboard.press(key); else await page.locator(".guide-stage").click({ position: { x: 3, y: 3 } });
    await book.locator("textarea").waitFor({ state: "detached" });
  };
  await write(book.locator(".guide-title button"), "工业入门", "Enter");
  await write(book.locator(".guide-intro > button"), "从第一台机器到自动化。");
  assert.match(await tree.locator(".tree-entry").first().innerText(), /工业入门/);

  await tree.getByRole("button", { name: /添加分类/ }).click();
  await tree.locator(".tree-rename").fill("电力");
  await page.keyboard.press("Enter");
  await tree.getByRole("button", { name: /添加条目/ }).last().click();
  await tree.locator(".tree-rename").fill("发电机");
  await page.keyboard.press("Enter");
  assert.equal(await book.getAttribute("data-guide-place"), "entry");

  // A long text goes over the edge. One press takes the rest to the next page.
  const long = Array.from({ length: 30 }, (_, i) => `第${i + 1}句说明发电机怎样工作。`).join("");
  await write(book.locator(".guide-reading > div:not(.guide-title) > button").first(), long);
  assert.equal(await book.locator(".guide-reading[data-over]").count(), 1);
  assert.match(await page.locator(".issue-count").innerText(), /警告/);
  await shot("over");
  while (await page.locator(".guide-page-tools .guide-over button").count()) await page.locator(".guide-page-tools .guide-over button").first().click();
  assert.ok(await page.locator(".guide-strip > button").count() >= 1);
  await page.locator(".guide-strip > button").first().click();
  await page.locator('[data-guide-tools="0"]').getByRole("button", { name: /分隔线/ }).click();
  await page.locator('[data-guide-tools="0"]').getByRole("button", { name: /文字/ }).click();
  await book.locator("textarea").fill("§l注意§r：先接地。");
  await page.locator(".guide-stage").click({ position: { x: 3, y: 3 } });
  await settings.getByRole("button", { name: "居中" }).click();
  assert.equal(await book.locator(".guide-centred").count(), 1);
  await shot("entry");

  // Contents with rows of the author's choice.
  await tree.locator(".tree-entry").first().click();
  await settings.locator(".guide-rows select").first().selectOption("1");
  assert.deepEqual(await book.locator(".guide-names > div").evaluateAll(rows => rows.map(row => row.children.length)), [1, 1]);
  await shot("home");
  await book.locator('.guide-names button[title="电力"]').click();
  assert.equal(await book.getAttribute("data-guide-place"), "category");
  await settings.getByRole("button", { name: "贴图式" }).click();
  await settings.getByRole("button", { name: "横式" }).click();
  await shot("category");

  // Deleting and undoing.
  await tree.locator(".tree-entry", { hasText: "电力" }).click({ button: "right" });
  page.once("dialog", box => box.accept());
  await page.getByRole("menuitem", { name: "删除", exact: true }).click();
  assert.equal(await tree.locator(".tree-entry", { hasText: "发电机" }).count(), 0);
  await page.keyboard.press("Control+z");
  await tree.locator(".tree-entry", { hasText: "发电机" }).waitFor();

  // Export, and the backup inside as a project.
  await page.locator('[data-tour="open-export"]').click();
  const confirm = dialog.getByRole("checkbox", { name: /确认带警告导出/ });
  const save = dialog.getByRole("button", { name: "下载", exact: true });
  await save.waitFor();
  if (await confirm.count()) await confirm.check();
  await shot("export");
  const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
  const bytes = await readFile(await download.path()), files = unzipSync(new Uint8Array(bytes));
  assert.ok(Object.keys(files).every(path => /^Guide_[BR]P\//.test(path)));
  assert.match(Buffer.from(files["Guide_RP/texts/zh_CN.lang"]).toString(), /=工业入门/);
  assert.ok(files["Guide_BP/btb_project.json"]);
  await dialog.getByText(/已导出/).waitFor();
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await page.keyboard.press("Control+o");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "guide.mcaddon", mimeType: "application/octet-stream", buffer: bytes });
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await tree.locator(".tree-entry", { hasText: "发电机" }).waitFor();

  // It is still a guide after a reload, and quests come back with their own project.
  await page.reload();
  await tree.locator(".tree-entry", { hasText: "工业入门" }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await book.waitFor();
  await shot("phone");
  assert.deepEqual(errors, []);
  if (process.env.KEEP_GUIDE) await (await import("node:fs/promises")).writeFile(process.env.KEEP_GUIDE, bytes);
} finally {
  await browser.close();
  await server.close();
}
