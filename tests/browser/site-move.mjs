import assert from "node:assert/strict";
import { chromium, webkit } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// docs/spec/site-domain.md §8. Two ports are two sites with separate storage.
const { base } = await resolveConfig({}, "build");
const serve = () => preview({ base, preview: { host: "127.0.0.1", port: 0, cors: true } });
const servers = [await serve(), await serve()];
const [oldSite, newSite] = servers.map(server => `http://127.0.0.1:${server.httpServer.address().port}${base}`);
const safari = process.env.MOVE_BROWSER === "webkit";
const browser = safari ? undefined : await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
// WebKit stores no files in a private session, so it gets a profile on disk.
const newContext = async options => browser ? browser.newContext(options)
  : webkit.launchPersistentContext(await mkdtemp(join(tmpdir(), "btb-move-")), options);
const shot = async (page, name) => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/${name}.png` }); };
const visit = async ({ active = true, to = newSite, viewport = { width: 1200, height: 800 } } = {}) => {
  const context = await newContext({ locale: "zh-CN", viewport, acceptDownloads: true });
  context.setDefaultTimeout(15000);
  await skipStartupDialogs(context);
  // Before the switch the old address is an ordinary site.
  await context.addInitScript(([oldSite, to, active]) => {
    const old = oldSite.startsWith(location.origin);
    if (old && !active && !localStorage.getItem("test.active")) return;
    window.__btbMove = old ? { to } : { from: oldSite };
  }, [oldSite, to, active]);
  const page = await context.newPage();
  return { context, page };
};
const read = page => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open("tzgq");
  open.onerror = () => reject(open.error);
  open.onsuccess = async () => {
    const all = name => new Promise(done => { const request = open.result.transaction(name).objectStore(name).getAll(); request.onsuccess = () => done(request.result); });
    const result = {
      projects: (await all("projects")).map(({ id, name, config }) => ({ id, name, quests: config.campaigns[0].quests.length })),
      sessions: (await all("sessions")).map(({ projectId, history }) => ({ projectId, history: history.length })),
      blobs: await Promise.all((await all("blobs")).map(async ({ id, projectId, blob }) => ({ id, projectId, type: blob.type, text: await blob.text() }))),
      packUi: await Promise.all((await all("packUi")).map(async ({ id, projectId, data }) => ({ id, projectId, text: await data.text() }))),
    };
    open.result.close();
    resolve(result);
  };
}));
const edit = (page, change) => page.evaluate(change => new Promise((resolve, reject) => {
  const open = indexedDB.open("tzgq");
  open.onsuccess = () => {
    const tx = open.result.transaction(["projects", "blobs", "packUi"], "readwrite"), store = tx.objectStore("projects"), all = store.getAll();
    all.onsuccess = () => {
      const row = all.result.find(row => row.name === change.from) ?? all.result[0];
      store.put({ ...row, name: change.name, updatedAt: row.updatedAt + 1000 });
      if (change.files) {
        tx.objectStore("blobs").put({ id: row.id + ":bg:test", projectId: row.id, logicalId: "bg:test", blob: new Blob(["picture"], { type: "image/png" }) });
        tx.objectStore("packUi").put({ id: "pack-1", projectId: row.id, data: new Blob(["pages"], { type: "application/json" }) });
      }
      if (change.second) store.put({ ...row, id: crypto.randomUUID(), name: change.second, updatedAt: row.updatedAt + 500 });
    };
    tx.oncomplete = () => { open.result.close(); resolve(); };
    tx.onerror = tx.onabort = () => reject(tx.error ?? Error("write failed"));
  };
}), change);
const editor = page => page.locator(".topbar").waitFor();

try {
  {
    // Nothing of their own: straight to the same page of the new site.
    const { context, page } = await visit();
    await page.goto(oldSite + "?template=abc123#here");
    await page.waitForURL(url => url.href.startsWith(newSite));
    assert.equal(page.url(), newSite + "?template=abc123#here");
    await page.goto(oldSite + "community/#/item/abc");
    await page.waitForURL(newSite + "community/#/item/abc");
    // Asked for from the new site, but there is nothing.
    await page.goto(oldSite + "?move=start");
    await page.getByText("旧网址里没有可以搬的项目").waitFor();
    await context.close();
  }
  {
    // The new address does not answer: the old one keeps working.
    const { context, page } = await visit({ to: "http://127.0.0.1:9/" });
    await page.goto(oldSite);
    await editor(page);
    assert.ok(page.url().startsWith(oldSite));
    // The untouched sample still counts as nothing after a reload.
    await page.reload();
    await editor(page);
    await context.close();
  }
  {
    const { context, page } = await visit({ active: false });
    await page.goto(oldSite);
    await editor(page);
    await page.waitForTimeout(800);
    await edit(page, { name: "我的书", files: true, second: "第二本" });
    await page.evaluate(() => { localStorage.setItem("test.active", "1"); localStorage.setItem("tzgq.advanced", "true"); });
    const before = await read(page);

    await page.goto(oldSite + "?template=abc");
    await page.getByText("这个浏览器里有 2 个项目").waitFor();
    await shot(page, "move-old");
    const popup = context.waitForEvent("page");
    await page.getByRole("button", { name: "搬到新网址" }).click();
    const arrived = await popup;
    await arrived.getByText("已从旧网址搬来 2 个项目").waitFor();
    await editor(arrived);
    await shot(arrived, "move-new");
    await page.getByText("搬好了，一共 2 个项目").waitFor();
    await shot(page, "move-done");
    assert.equal(await page.getByRole("link", { name: /^前往/ }).getAttribute("href"), newSite + "?template=abc");
    const after = await read(arrived);
    const byId = rows => [...rows].sort((a, b) => (a.id ?? a.projectId).localeCompare(b.id ?? b.projectId));
    assert.deepEqual(byId(after.projects), byId(before.projects));
    assert.deepEqual(byId(after.sessions), byId(before.sessions));
    assert.deepEqual(byId(after.blobs.filter(blob => blob.id.endsWith("bg:test"))), byId(before.blobs.filter(blob => blob.id.endsWith("bg:test"))));
    assert.deepEqual(after.packUi, before.packUi);
    assert.equal(await arrived.evaluate(() => localStorage.getItem("tzgq.advanced")), "true");
    assert.deepEqual(byId((await read(page)).projects), byId(before.projects));
    await arrived.close();

    // Again without changes: nothing is sent. Changed on both sides: both stay.
    const again = async () => {
      await page.goto(oldSite + "?move=start");
      const popup = context.waitForEvent("page");
      await page.getByRole("button", { name: "再搬一次" }).click();
      const next = await popup;
      await editor(next);
      return next;
    };
    let next = await again();
    await page.getByText("项目都已经在新网址了").waitFor();
    assert.equal((await read(next)).projects.length, 2);
    await edit(next, { from: "我的书", name: "新网址改过" });
    await edit(page, { from: "我的书", name: "旧网址又改" });
    await next.close();
    next = await again();
    await page.getByText("搬好了，一共 1 个项目").waitFor();
    assert.deepEqual((await read(next)).projects.map(row => row.name).sort(), ["新网址改过", "旧网址又改（旧网址）", "第二本"].sort());
    assert.equal((await read(next)).packUi.length, 1);
    await next.close();

    // The ZIP opens in the ordinary restore dialog.
    await page.goto(oldSite + "?move=start");
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "下载全部项目" }).click();
    const path = await (await file).path();
    await page.getByRole("button", { name: "这次先用旧网址" }).click();
    await editor(page);
    await page.getByRole("link", { name: /网站已搬到/ }).waitFor();
    await shot(page, "move-stay");
    await page.reload();
    await editor(page);
    const zip = path + ".zip";
    await writeFile(zip, await readFile(path));
    await page.keyboard.press("Control+O");
    await page.locator("dialog[open] input[type=file]").setInputFiles(zip);
    await page.locator("dialog[open]").getByRole("button", { name: "导入", exact: true }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    assert.equal((await read(page)).projects.length, 4);
    await context.close();
  }
  {
    // A page that is not the old site gets no answer, and a message with the wrong code is ignored.
    const { context, page } = await visit();
    await page.goto(newSite + "?move=wrong");
    await editor(page);
    assert.equal(new URL(page.url()).search, "");
    await context.close();
  }
  {
    const { context, page } = await visit({ active: false, viewport: { width: 390, height: 844 } });
    await page.goto(oldSite);
    await editor(page);
    await page.waitForTimeout(800);
    await edit(page, { name: "手机上的书" });
    await page.evaluate(() => localStorage.setItem("test.active", "1"));
    // In-app browsers open no second page.
    await page.addInitScript(() => { window.open = () => null; });
    await page.goto(oldSite);
    await page.getByRole("button", { name: "搬到新网址" }).click();
    await page.getByText("新页面打不开").waitFor();
    await shot(page, "move-blocked");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await context.close();
  }
} finally {
  await browser?.close();
  for (const server of servers) await new Promise(resolve => server.httpServer.close(resolve));
}
