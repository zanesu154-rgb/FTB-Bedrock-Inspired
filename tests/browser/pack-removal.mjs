import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
  await page.goto(url);
  const fileMenu = page.getByText("文件", { exact: true });
  const openMenu = async () => { if (!await page.locator(".file-menu").evaluate(node => node.open)) await fileMenu.click(); };
  await fileMenu.click();
  async function pack(name, id) {
    const zip = new JSZip();
    zip.file("manifest.json", JSON.stringify({ header: { name } }));
    zip.file("items/token.json", JSON.stringify({ "minecraft:item": { description: { identifier: id }, components: { "minecraft:display_name": name } } }));
    return { name: `${name}.mcaddon`, mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }) };
  }
  const mainInput = page.getByLabel("导入主包", { exact: true });
  const addonInput = page.getByLabel("追加附属", { exact: true });
  await mainInput.setInputFiles(await pack("base", "sample:base"));
  await addonInput.setInputFiles([await pack("used", "minecraft:torch"), await pack("unused", "sample:unused")]);
  await page.waitForTimeout(450);
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("tzgq"); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction(["projects", "sessions"], "readwrite");
      const change = config => { for (const campaign of config.campaigns) for (const quest of campaign.quests) quest.icon = "minecraft:torch"; };
      for (const name of ["projects", "sessions"]) {
        const store = tx.objectStore(name), req = store.getAll();
        req.onsuccess = () => { for (const row of req.result) {
          if (row.config) change(row.config);
          if (row.history) row.history.forEach(entry => change(entry.config));
          store.put(row);
        } };
      }
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await fileMenu.click();
  const toggle = page.getByRole("button", { name: "已启用的附属包" });
  await toggle.click();
  const addons = page.locator(".addon-list li");
  await addons.nth(1).waitFor();
  await addons.filter({ hasText: /^unused\.mcaddon$/ }).getByRole("button", { name: "删除包" }).click();
  assert.equal(await page.getByRole("dialog", { name: "删除包" }).count(), 0);
  assert.equal(await addons.count(), 1);
  await page.keyboard.press("Control+z");
  await addons.nth(1).waitFor();

  await addons.filter({ hasText: /^used\.mcaddon$/ }).getByRole("button", { name: "删除包" }).click();
  const dialog = page.getByRole("dialog", { name: "删除包" });
  await dialog.waitFor();
  assert.equal(await dialog.locator(".pack-references li").count(), 20);
  assert.match(await dialog.innerText(), /另有 \d+ 处/);
  assert.ok(await dialog.innerText().then(text => text.includes("minecraft:torch")));
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  assert.equal(await addons.count(), 2);
  await openMenu();
  await addons.filter({ hasText: /^used\.mcaddon$/ }).getByRole("button", { name: "删除包" }).click();
  // Reference links navigate to the original quest without deleting the pack.
  await dialog.locator(".pack-references button").first().click();
  assert.ok(await page.locator('[data-quest="ready"]').count());
  await openMenu();
  await addons.filter({ hasText: /^used\.mcaddon$/ }).getByRole("button", { name: "删除包" }).click();
  await dialog.getByRole("button", { name: "删除", exact: true }).click();
  assert.equal(await addons.count(), 1);
  await page.keyboard.press("Control+z");
  await openMenu();
  assert.equal(await addons.count(), 2);
  await page.keyboard.press("Control+Shift+z");
  assert.equal(await addons.count(), 1);
  await page.waitForTimeout(450);
  await page.reload();
  await fileMenu.click();
  await toggle.click();
  assert.equal(await addons.count(), 1);
  await page.keyboard.press("Control+z");
  assert.equal(await addons.count(), 1, "reload must discard removal undo history");

  // Simulate a legacy merged catalog; merely viewing it must not write a migration.
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("tzgq"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("blobs", "readwrite"), store = tx.objectStore("blobs");
      const request = store.getAll();
      request.onsuccess = async () => {
        const row = request.result.find(row => row.logicalId === "tzgq/main-pack-resources.json");
        const content = JSON.parse(await row.blob.text());
        // Blob.text is asynchronous: write in a fresh transaction.
        const next = db.transaction("blobs", "readwrite");
        next.objectStore("blobs").put({ ...row, blob: new Blob([JSON.stringify({ ...content.packs[0].resources, packFiles: ["Legacy main", "Legacy addon"] })]) });
        next.oncomplete = resolve; next.onerror = () => reject(next.error);
      };
      request.onerror = () => reject(request.error);
    });
    db.close();
  });
  await page.reload();
  await fileMenu.click();
  await toggle.click();
  await page.getByText("重新导入主包和附属包后即可单独删除", { exact: true }).waitFor();
  assert.equal(await addons.getByRole("button", { name: "删除包" }).isDisabled(), true);
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(async () => {
    const db = await new Promise(resolve => { const req = indexedDB.open("tzgq"); req.onsuccess = () => resolve(req.result); });
    const rows = await new Promise(resolve => { const req = db.transaction("blobs").objectStore("blobs").getAll(); req.onsuccess = () => resolve(req.result); });
    const row = rows.find(row => row.logicalId === "tzgq/main-pack-resources.json");
    const content = JSON.parse(await row.blob.text()); db.close(); return Object.hasOwn(content, "packs");
  }), false, "viewing legacy pack names must not persist migration");
  await page.locator(".pack-name-row").filter({ hasText: "Legacy main" }).getByRole("button", { name: "删除包" }).click();
  await dialog.waitFor();
  assert.ok((await dialog.innerText()).includes("主包和所有附属包"));
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  assert.equal(await addons.count(), 1);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
