import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(8000);
  await skipStartupDialogs(page);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const file = page.getByText("文件", { exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  await file.waitFor();
  const original = await page.evaluate(async () => {
    const db = await new Promise(resolve => { indexedDB.open("tzgq").onsuccess = e => resolve(e.target.result); });
    const tx = db.transaction("projects", "readwrite");
    const table = tx.objectStore("projects");
    const first = await new Promise(resolve => { table.getAll().onsuccess = e => resolve(e.target.result[0]); });
    first.config.campaigns[0].quests[0].rewards = [{
      id: "draw", type: "random", pool: [1, 2, 1e20].map(weight => ({
        weight, reward: { type: "xp", amount: 5, unit: "levels" },
      })),
    }];
    table.add({ ...first, id: "broken", name: "Broken", updatedAt: Date.now() + 1000 });
    await new Promise(resolve => { tx.oncomplete = resolve; });
    db.close();
    return first.name;
  });
  await page.reload();
  await button("返回项目列表").click();
  await button(original).click();
  await file.waitFor();
  await page.reload();
  await button("返回项目列表").click();
  await button("新建项目").click();
  await file.waitFor();
  await file.click();
  await page.getByText("Broken", { exact: true }).first().click();
  await button("尝试修复并打开").click();
  await page.locator("li").filter({ hasText: "campaigns.0.quests.0.rewards.0.pool.2.weight" }).waitFor();
  assert.match(await page.locator("main li").innerText(), /100000000000000000000 → 1000000/);
  await button("取消").click();
  await button("尝试修复并打开").click();
  await button("确认修复并打开").click();
  await file.waitFor();
  await page.reload();
  await file.waitFor();
  await page.locator('[data-quest="ready"] svg').click();
  await page.locator('details[data-tour="rewards"] > summary').click();
  const weight = page.locator('input[data-issue-field="rewards.0.pool.2.weight"]');
  await weight.waitFor();
  assert.equal(await weight.inputValue(), "1000000");
  await weight.fill("1e20");
  await weight.press("Enter");
  assert.equal(await weight.inputValue(), "1000000");
  assert.equal(await weight.getAttribute("aria-invalid"), "true");
  await weight.fill("25");
  await weight.press("Enter");
  await page.waitForFunction(async () => {
    const db = await new Promise(resolve => { indexedDB.open("tzgq").onsuccess = e => resolve(e.target.result); });
    const read = db.transaction("projects").objectStore("projects").get("broken");
    const project = await new Promise(resolve => { read.onsuccess = () => resolve(read.result); });
    db.close();
    return project.config.campaigns[0].quests[0].rewards[0].pool[2].weight === 25;
  });
  await page.reload();
  await file.waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
