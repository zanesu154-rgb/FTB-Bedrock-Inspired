import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  const variants = JSON.parse(await readFile("src/editor/entityArtVariants.json", "utf8"));
  await page.route("**/editor-art/index.json", route => route.fulfill({
    json: { items: [], blocks: [], entities: Object.values(variants).flat() },
  }));
  // Build a valid 64×64 PNG for the mocked Release archive.
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    canvas.getContext("2d").fillRect(0, 0, 64, 64);
    return canvas.toDataURL().split(",")[1];
  });
  await page.route("**/editor-art/entities/*.png", route => route.fulfill({
    contentType: "image/png", body: Buffer.from(png, "base64"),
  }));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.getByText("文件", { exact: true }).click();
  await page.getByRole("button", { name: "导入备份" }).click();
  const dialog = page.getByRole("dialog", { name: "导入备份" });
  const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
  const tasks = backup.config.campaigns[0].quests.filter(quest => quest.pageId === "route");
  for (const quest of tasks.slice(0, 2)) quest.icon = "minecraft:villager_v2";
  tasks[0].conditions = [{ id: "hunt", type: "kill", entityId: "minecraft:villager_v2", count: 1 }];
  await dialog.locator("input[type=file]").setInputFiles({
    name: "villagers.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
  });
  await dialog.getByRole("button", { name: "导入", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "编辑", exact: true }).click();

  const nodeIcons = page.locator(".node-icon[href*='/entities/villager_']");
  await nodeIcons.first().waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => Array.from(document.querySelectorAll(".node-icon"))
    .filter(icon => icon.getAttribute("href")?.includes("/entities/villager_"))
    .every(icon => icon.getAttribute("href").endsWith("villager_desert.png")));
  assert.equal(await nodeIcons.count(), 2);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(() => document.querySelector(".node-icon[href$='villager_jungle.png']"));
  let frames = await nodeIcons.evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
  assert.equal(new Set(frames).size, 1);

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  frames = await nodeIcons.evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
  await page.waitForTimeout(1650);
  assert.deepEqual(await nodeIcons.evaluateAll(nodes => nodes.map(node => node.getAttribute("href"))), frames);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => document.querySelector(".node-icon[href$='villager_plains.png']"));

  await page.locator(`[data-quest="${tasks[0].id}"] svg`).click();
  await page.locator(".entry-toolbar").getByRole("button", { name: "添加条件" }).click();
  await page.getByRole("menuitem", { name: /击杀/ }).click();
  const picker = page.getByRole("dialog", { name: "选择资源 · 实体" });
  await picker.getByRole("textbox").fill("villager_v2");
  const pickerFrame = picker.getByRole("button", { name: / · minecraft:villager_v2$/ }).locator("img");
  await pickerFrame.waitFor();
  const [pickerIcon, nodeIcon] = await page.evaluate(() => [
    document.querySelector('button[aria-label$=" · minecraft:villager_v2"] img')?.getAttribute("src"),
    document.querySelector(".node-icon[href*='/entities/villager_']")?.getAttribute("href"),
  ]);
  assert.ok(pickerIcon);
  assert.equal(pickerIcon, nodeIcon);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await page.locator(`[data-preview-quest="${tasks[0].id}"]`).click();
  const goal = '[data-ui-control^="condition_"][data-texture="textures/tzgq/icons/entity_villager_v2"] image';
  const goalIcon = page.locator(goal).first();
  await goalIcon.waitFor();
  const first = await goalIcon.getAttribute("href");
  await page.waitForFunction(({ goal, first }) => Array.from(document.querySelectorAll(goal)).some(node =>
    node.getAttribute("href") !== first), { goal, first });
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
