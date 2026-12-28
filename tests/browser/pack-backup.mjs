import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync, zipSync, strToU8 } from "fflate";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The project backup inside an exported add-on (docs/spec/pack-backup.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/pack-backup-${name}.png` }); };
  const dialog = page.locator("dialog[open]").last();
  const exportPack = async embed => {
    await page.getByRole("button", { name: /^导出/ }).first().click();
    const box = dialog.getByRole("checkbox", { name: "附带项目备份" });
    await box.waitFor();
    if (await box.isChecked() !== embed) await box.click();
    if (embed) await dialog.getByText(/约 \d+ KB/).waitFor();
    const confirm = dialog.getByRole("checkbox", { name: /确认带警告导出/ });
    if (await confirm.count() && !await confirm.isChecked()) await confirm.check();
    if (embed) await shot("export");
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "下载", exact: true }).click()]);
    const bytes = new Uint8Array(await readFile(await download.path()));
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    return bytes;
  };
  const open = async (name, bytes) => {
    await page.keyboard.press("Control+o");
    await dialog.locator('input[type="file"]').setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) });
  };
  const uuid = bytes => JSON.parse(Buffer.from(unzipSync(bytes)["Quests_BP/manifest.json"]).toString()).header.uuid;

  const pack = await exportPack(true);
  assert.ok(unzipSync(pack)["Quests_BP/btb_project.json"]);

  // Phones may rename the add-on to .zip. The same pack goes on by default.
  await open("quests.zip", pack);
  const choice = dialog.locator("[data-pack-backup]");
  await choice.waitFor();
  assert.deepEqual(await choice.getByRole("radio").evaluateAll(list => list.map(input => input.checked)), [true, false]);
  await shot("import");
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await choice.waitFor({ state: "detached" });
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const again = await exportPack(false);
  assert.equal(uuid(again), uuid(pack));
  assert.equal(unzipSync(again)["Quests_BP/btb_project.json"], undefined);

  // As a new project it is a pack of its own.
  await open("quests.mcaddon", pack);
  await choice.getByRole("radio", { name: "作为新项目" }).check();
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await choice.waitFor({ state: "detached" });
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  assert.notEqual(uuid(await exportPack(true)), uuid(pack));

  // An add-on without a backup says so and cannot be imported.
  await open("other.mcaddon", zipSync({ "BP/manifest.json": strToU8("{}") }));
  await dialog.getByText("这个附加包里没有项目备份。").waitFor();
  assert.equal(await dialog.getByRole("button", { name: "导入", exact: true }).isDisabled(), true);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
