import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";
import { dynamicProperties, table, world } from "../world-fixture.mjs";

// Quests changed in the game come back into the project (docs/spec/ingame-editor.md §4.5).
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
  const quest = page.locator('[data-quest="ready"] svg').first();
  await quest.waitFor();
  const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/game-edits-${name}.png` }); };
  const dialog = page.locator("dialog[open]").last();
  const menu = async () => { await page.locator('[data-tour="file-toggle"]').click(); };
  const save = async action => { const [download] = await Promise.all([page.waitForEvent("download"), action()]); return readFile(await download.path()); };
  const restore = async file => {
    await page.keyboard.press("Control+o");
    await dialog.locator('input[type="file"]').setInputFiles({ name: "project.json", mimeType: "application/json", buffer: Buffer.from(file) });
    await dialog.getByRole("button", { name: "导入", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await quest.waitFor();
  };
  const backup = async () => JSON.parse(await save(() => page.keyboard.press("Control+s")));

  const original = await backup();

  await page.getByRole("button", { name: /^导出/ }).first().click();
  const confirm = dialog.getByRole("checkbox", { name: /确认带警告导出/ });
  await dialog.getByText(/约 \d+ KB/).waitFor();
  // Off by default; the steps are one click away, and open once the pack was made.
  const option = dialog.getByRole("checkbox", { name: "游戏内编辑" });
  assert.equal(await option.isChecked(), false);
  assert.equal(await dialog.locator(".game-edit-steps").count(), 0);
  await option.check();
  await dialog.getByText("需要 26.50 或更高版本").waitFor();
  assert.equal(await dialog.locator(".game-edit-steps").getAttribute("open"), null);
  if (await confirm.count() && !await confirm.isChecked()) await confirm.check();
  const pack = unzipSync(new Uint8Array(await save(() => dialog.getByRole("button", { name: "下载", exact: true }).click())));
  await dialog.locator(".game-edit-steps[open]").waitFor();
  await shot("option");
  await page.setViewportSize({ width: 390, height: 800 });
  await shot("option-phone");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  const manifest = JSON.parse(strFromU8(pack["Quests_BP/manifest.json"]));
  assert.deepEqual(manifest.header.min_engine_version, [1, 26, 50]);
  const prints = JSON.parse(/questPrints = (.*);/.exec(strFromU8(pack["Quests_BP/scripts/generated/edit.js"]))[1]);
  const patch = (id, change) => ({ [`tzgq:e1:trail:${id}`]: JSON.stringify({ v: 1, build: "b", base: prints.trail[id], ...change }) });
  const bytes = world({
    "db/000005.ldb": table([["DynamicProperties", dynamicProperties({ [manifest.header.uuid]: {
      ...patch("ready", { title: "游戏里的名字", titleIn: "zh_CN", rewards: [{ id: "torch", count: 9 }, { id: "xp", gone: true }, { id: "e1", type: "item", itemId: "minecraft:bread", count: 2 }] }),
      ...patch("supplies", { optional: true }),
      ...patch("nobody", { title: "x" }),
    } })]], 5),
    "behavior_packs/quests/manifest.json": pack["Quests_BP/manifest.json"],
    "behavior_packs/quests/btb_project.json": pack["Quests_BP/btb_project.json"],
  });
  const open = async file => {
    await menu();
    await page.locator("[data-game-edits-open]").click();
    await dialog.locator('input[type="file"]').setInputFiles({ name: "world.mcworld", mimeType: "application/octet-stream", buffer: Buffer.from(file) });
  };

  await open(new TextEncoder().encode("no world"));
  await dialog.getByText("这不是 Minecraft 世界文件").waitFor();
  await shot("wrong");
  await page.keyboard.press("Escape");

  // The project of the pack: everything is selected.
  await open(bytes);
  const row = id => dialog.locator(`[data-game-edit="trail/${id}"]`);
  await row("ready").waitFor();
  assert.equal(await dialog.locator("[data-game-edits-other]").count(), 0);
  assert.equal(await row("ready").getByRole("checkbox").isChecked(), true);
  const text = await row("ready").innerText();
  assert.match(text, /名称[\s\S]*→ 游戏里的名字/);
  assert.match(text, /其他语言的文字没有改/);
  assert.equal(await row("ready").locator("dl > div").count(), 4);
  await dialog.getByText("有 1 个改过的任务在这个项目里找不到。").waitFor();
  await shot("list");
  await page.setViewportSize({ width: 390, height: 800 });
  await shot("phone");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await row("supplies").getByRole("checkbox").uncheck();
  await dialog.getByRole("button", { name: "合并 1 个任务到项目" }).click();
  await dialog.getByText("已合并 1 个任务。").waitFor();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  const merged = await backup();
  const quests = merged.config.campaigns[0].quests, ready = quests.find(entry => entry.id === "ready");
  assert.deepEqual(ready.rewards, [{ id: "torch", type: "item", itemId: "minecraft:torch", count: 9 }, { id: "e1", type: "item", itemId: "minecraft:bread", count: 2 }]);
  assert.equal(merged.lang.zh_CN[ready.titleKey], "游戏里的名字");
  assert.equal(quests.find(entry => entry.id === "supplies").optional, original.config.campaigns[0].quests.find(entry => entry.id === "supplies").optional);

  // Merged quests are not offered again; the other one still is.
  await open(bytes);
  await row("supplies").waitFor();
  assert.equal(await row("ready").count(), 0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  const undone = await backup();
  assert.deepEqual(undone.config.campaigns[0].quests.find(entry => entry.id === "ready").rewards, original.config.campaigns[0].quests.find(entry => entry.id === "ready").rewards);

  // Another project: says so, does not select what differs, and can open the one in the world.
  const stranger = { ...undone, exportIdentity: null };
  stranger.config.campaigns[0].quests.find(entry => entry.id === "ready").optional = true;
  await restore(JSON.stringify(stranger));
  await open(bytes);
  await dialog.locator("[data-game-edits-other]").waitFor();
  assert.equal(await row("ready").getByRole("checkbox").isChecked(), false);
  await row("ready").getByText("导出之后，这个任务在网页里也改过").waitFor();
  await shot("other");
  await dialog.getByRole("button", { name: "打开世界里的项目" }).click();
  await dialog.locator("[data-game-edits-other]").waitFor({ state: "detached" });
  await dialog.getByRole("button", { name: "合并 2 个任务到项目" }).click();
  await dialog.getByText("已合并 2 个任务。").waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
