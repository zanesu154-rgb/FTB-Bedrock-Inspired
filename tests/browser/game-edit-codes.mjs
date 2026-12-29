import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { strFromU8, strToU8, unzipSync } from "fflate";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { deflate, digitRoom, qrCode, SIZE } from "../game-codes-fixture.mjs";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// Screenshots of the QR codes from the game (docs/spec/ingame-editor.md §4.5).
const LINK = "https://beatthebedrock.com/#edit=";
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const crc = bytes => { let value = -1; for (const byte of bytes) { value ^= byte; for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0); } return ~value >>> 0; };
const digitsOf = bytes => { let text = ""; for (let at = 0; at < bytes.length; at += 6) { const part = bytes.subarray(at, at + 6); text += String(part.reduce((sum, byte) => sum * 256 + byte, 0)).padStart([0, 3, 5, 8, 10, 13][part.length] ?? 15, "0"); } return text; };
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  page.setDefaultTimeout(30000);
  const errors = [], hosts = new Set();
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => { if (request.url().includes("wasm")) hosts.add(new URL(request.url()).hostname); });
  await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
  await skipStartupDialogs(page);
  const address = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
  await page.goto(address);
  const quest = page.locator('[data-quest="ready"] svg').first(), dialog = page.locator("dialog[open]").last();
  await quest.waitFor();
  const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/game-codes-${name}.png` }); };
  const save = async action => { const [download] = await Promise.all([page.waitForEvent("download"), action()]); return readFile(await download.path()); };
  const original = JSON.parse(await save(() => page.keyboard.press("Control+s")));
  await page.keyboard.press("Control+o");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "project.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...original, config: { ...original.config, ingameEditing: true } })) });
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await quest.waitFor();
  await page.getByRole("button", { name: /^导出/ }).first().click();
  await dialog.getByText(/约 \d+ KB/).waitFor();
  const confirm = dialog.getByRole("checkbox", { name: /确认带警告导出/ });
  if (await confirm.count() && !await confirm.isChecked()) await confirm.check();
  const pack = unzipSync(new Uint8Array(await save(() => dialog.getByRole("button", { name: "下载", exact: true }).click())));
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  const generated = strFromU8(pack["Quests_BP/scripts/generated/edit.js"]);
  const value = name => JSON.parse(new RegExp(`${name} = (.*);`).exec(generated)[1]);
  assert.ok(pack["Quests_RP/font/glyph_ED.png"]);

  let about = "";
  for (let i = 0, seed = 7; i < 700; i++) { seed = seed * 48271 % 2147483647; about += String.fromCharCode(0x4e00 + seed % 8000); }
  const codes = changes => {
    const data = deflate(strToU8(JSON.stringify({ p: value("packId"), n: value("packName"), e: Object.fromEntries(Object.entries(changes).map(([id, change]) => ["trail/" + id, { v: 1, build: "b", base: value("questPrints").trail[id], ...change }])) })), strToU8(value("packWords")));
    const count = Math.ceil(data.length / 800), size = Math.ceil(data.length / count), sum = crc(data);
    return Array.from({ length: count }, (_, index) => digitsOf(Uint8Array.from([1, index, count, sum >>> 24, sum >>> 16 & 255, sum >>> 8 & 255, sum & 255, ...data.subarray(index * size, (index + 1) * size)])));
  };
  // A screenshot: the code on its paper, in front of a dark game, saved as a JPEG.
  const picture = async (digits, time) => {
    const grid = [...qrCode(LINK, digits)];
    const data = await page.evaluate(([modules, side]) => {
      const canvas = document.createElement("canvas"); canvas.width = 2412; canvas.height = 1080;
      const context = canvas.getContext("2d"); context.fillStyle = "#222"; context.fillRect(0, 0, 2412, 1080); context.fillStyle = "#fff"; context.fillRect(600, 100, 981, 872); context.fillStyle = "#000";
      modules.forEach((dark, at) => { if (dark) context.fillRect(636 + at % side * 9, 132 + Math.floor(at / side) * 8, 9, 8); });
      return canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
    }, [grid, SIZE]);
    return { name: `shot-${time}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(data, "base64") };
  };
  assert.equal(digitRoom(LINK), 2146);
  const all = codes({ ready: { title: "新名字", titleIn: "zh_CN", about, aboutIn: "zh_CN" }, supplies: { optional: true } });
  assert.ok(all.length > 1);
  const shots = []; for (const digits of all) shots.push(await picture(digits, shots.length));

  await page.locator('[data-tour="file-toggle"]').click();
  await page.locator("[data-game-edits-open]").click();
  const input = dialog.locator('input[type="file"]'), row = id => dialog.locator(`[data-game-edit="trail/${id}"]`);
  await input.setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await dialog.getByText("这不是 Minecraft 世界文件，也不是图片。").waitFor();
  // The last one first: the rest is asked for, and nothing is merged yet.
  await input.setInputFiles(shots.at(-1));
  await dialog.locator('[data-game-codes="missing"]').getByText(/还缺第 1/).waitFor();
  assert.equal(await dialog.locator("[data-game-edit]").count(), 0);
  await shot("missing");
  await input.setInputFiles(shots.slice(0, -1));
  await dialog.locator('[data-game-codes="complete"]').waitFor();
  assert.equal(await row("ready").getByRole("checkbox").isChecked(), true);
  assert.equal(await dialog.locator("[data-game-edits-other]").count(), 0);
  await shot("complete");
  await dialog.getByRole("button", { name: "合并 2 个任务到项目" }).click();
  await dialog.getByText("已合并 2 个任务。").waitFor();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  const merged = JSON.parse(await save(() => page.keyboard.press("Control+s")));
  assert.equal(merged.lang.zh_CN[merged.config.campaigns[0].quests.find(entry => entry.id === "ready").descriptionKey], about);
  assert.deepEqual([...hosts], ["127.0.0.1"]);

  // Another device scans the codes: every one opens the site again.
  const next = codes({ ready: { title: "扫码的名字", titleIn: "zh_CN", about: [...about].reverse().join(""), aboutIn: "zh_CN" } });
  assert.ok(next.length > 1);
  for (const [index, digits] of next.entries()) {
    await page.goto(`${address}favicon.svg`);
    await page.goto(`${address}#edit=${digits}`);
    await dialog.locator(`[data-game-codes="${index + 1 < next.length ? "missing" : "complete"}"]`).waitFor();
    assert.equal(new URL(page.url()).hash, "");
  }
  await row("ready").getByText("扫码的名字").waitFor();
  await shot("link");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
