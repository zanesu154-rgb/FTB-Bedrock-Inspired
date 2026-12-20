import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const phone of [false, true]) {
    const page = await browser.newPage({ locale: "zh-CN", hasTouch: phone, isMobile: phone,
      viewport: phone ? { width: 390, height: 844 } : { width: 1500, height: 960 } });
    page.setDefaultTimeout(8000);
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    const summary = page.locator(phone ? ".compact-menu > summary" : ".file-menu > summary");
    const list = async () => {
      if (!await page.locator(".project-list-row").first().isVisible()) await summary.click();
    };
    const active = page.locator(".project-current-name");
    const menu = page.getByRole("menu");
    const action = name => menu.getByRole("menuitem", { name, exact: true });
    const row = name => page.locator(".project-list-row").filter({ has: page.getByTitle(name, { exact: true }) });
    const more = name => row(name).getByRole("button", { name: "项目操作 " + name, exact: true });
    await list();
    const original = await active.innerText();
    for (const dismiss of [() => page.mouse.click(5, 5), () => page.keyboard.press("Escape")]) {
      await more(original).click();
      await menu.waitFor();
      await dismiss();
      await menu.waitFor({ state: "hidden" });
      assert.ok(await more(original).isVisible());
      await dismiss();
      await more(original).waitFor({ state: "hidden" });
      await list();
    }
    await more(original).click();
    await menu.waitFor();
    assert.equal(await action("打开").count(), 0);
    await action("重命名").click();
    const dialog = page.getByRole("dialog");
    const name = dialog.getByLabel("项目名");
    await name.click();
    await name.fill("   ");
    assert(await dialog.getByRole("button", { name: "确认" }).isDisabled());
    await name.fill("Now");
    await name.press("Enter");
    await active.filter({ hasText: "Now" }).waitFor();
    assert.ok(await more("Now").isVisible());
    await more("Now").click();
    await action("复制").click();
    await list();
    const copy = "Now 副本";
    await more(copy).waitFor();
    assert.equal(await active.innerText(), "Now");
    if (phone) {
      const cdp = await page.context().newCDPSession(page);
      const label = row(copy).locator("button").first();
      await label.scrollIntoViewIfNeeded();
      const box = await label.boundingBox();
      const point = { x: box.x + 20, y: box.y + box.height / 2 };
      const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      await touch("touchStart", point);
      await touch("touchMove", { ...point, x: point.x + 30 });
      await page.waitForTimeout(600);
      await touch("touchEnd");
      assert.equal(await menu.count(), 0);
      await touch("touchStart", point);
      await menu.waitFor();
      await touch("touchEnd");
    } else {
      await more(copy).click();
    }
    await action("打开").waitFor();
    assert.equal(await active.innerText(), "Now");
    const [download] = await Promise.all([page.waitForEvent("download"), action("导出备份").click()]);
    assert.equal(JSON.parse(await readFile(await download.path(), "utf8")).name, copy);
    await list();
    await more(copy).click();
    await action("删除").click();
    await dialog.getByText(copy, { exact: true }).waitFor();
    const rows = page.locator(".project-list-row");
    const before = await rows.count();
    await dialog.locator(".modal-panel").click({ position: { x: 12, y: 12 } });
    assert.ok(await more(copy).isVisible());
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.ok(await more(copy).isVisible());
    assert.equal(await rows.count(), before);
    await more(copy).click();
    await action("删除").click();
    await dialog.getByRole("button", { name: "删除" }).click();
    await dialog.waitFor({ state: "hidden" });
    await row(copy).waitFor({ state: "detached" });
    assert.ok(await more("Now").isVisible());
    assert.equal(await rows.count(), before - 1);
    assert.equal(await row(copy).count(), 0);
    await page.mouse.click(5, 5);
    await more("Now").waitFor({ state: "hidden" });
    assert.equal(await active.innerText(), "Now");
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
