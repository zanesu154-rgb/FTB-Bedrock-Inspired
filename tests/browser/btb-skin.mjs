import { skipStartupDialogs } from "./helpers/startup.mjs";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.getByText("文件", { exact: true }).click();
    await page.getByRole("button", { name: "导入备份" }).click();
    const dialog = page.getByRole("dialog", { name: "导入备份" });
    const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
    const trail = backup.config.campaigns.find(campaign => campaign.id === "trail");
    const tall = trail.chapters[0].pages.find(entry => entry.id === "layout_demo");
    tall.width = 360;
    for (const quest of trail.quests.filter(quest => quest.pageId === tall.id)) {
      quest.x = Math.round(quest.x * 0.67);
      quest.frameSize = 22;
    }
    await dialog.locator("input[type=file]").setInputFiles({
      name: "trail-phone.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
    });
    await dialog.getByRole("button", { name: "导入", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "外观", exact: true }).click();
    await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("btb");
    // Imports may restore the saved player/edit mode.
    const player = page.getByRole("button", { name: "玩家视角", exact: true });
    await player.click();

    // The last frame remains visible but inert while a new page is generated.
    const shell = page.locator(".package-viewport:not([inert]) .package-shell");
    const control = name => shell.locator(`[data-ui-control="${name}"]`);
    const toggle = control("btb_drawer_toggle");
    const drawer = control("btb_drawer");
    const handle = control("btb_drawer_toggle_close");
    const graph = control("graph");
    const footer = control("footer");
    const rail = control("btb_drawer_rail");
    await graph.locator('[data-preview-quest="ready"]').waitFor();
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    const near = (a, b) => assert.ok(Math.abs(a - b) < 0.5, `${a} ≠ ${b}`);
    const assertClosedHandle = async () => {
      const [strip, grip] = await Promise.all([rail.boundingBox(), toggle.boundingBox()]);
      const zoom = strip.width / 12;
      near(grip.x - strip.x, 2 * zoom);
      near(grip.width, 8 * zoom);
      near(grip.height, 16 * zoom);
      near(grip.y + grip.height / 2, strip.y + strip.height / 2);
      assert.ok(grip.x >= strip.x && grip.x + grip.width <= strip.x + strip.width);
      assert.ok(grip.y >= strip.y && grip.y + grip.height <= strip.y + strip.height);
    };
    await assertClosedHandle();
    const [g, f, r, t] = await Promise.all([graph, footer, rail, toggle].map(node => node.boundingBox()));
    const scale = r.width / 12;
    near(r.x + r.width + 3 * scale, g.x);
    near(r.y + r.height, f.y);
    near(r.x, f.x);
    near(f.x + f.width, g.x + g.width + 3 * scale);
    near(t.y + t.height / 2, r.y + r.height / 2);
    for (let attempt = 0; attempt < 2; attempt++) {
      await toggle.click();
      await drawer.waitFor();
      const d = await drawer.boundingBox();
      near(d.x, r.x);
      near(d.y, r.y);
      assert.equal(await rail.count(), 0);
      near(d.y + d.height, f.y);
      assert.equal(await drawer.evaluate(node => node.getAnimations({ subtree: true }).length), 0);
      const blank = { x: d.x + d.width / 2, y: d.y + d.height - 5 };
      assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute("data-ui-control"), blank), "drawer_input_blocker");
      await page.mouse.click(blank.x, blank.y);
      assert.equal(await shell.locator('[data-ui-control^="tzgq_detail_"]').count(), 0);
      const h = await handle.boundingBox();
      near(h.x, d.x + d.width);
      near(h.y + h.height / 2, d.y + d.height / 2);
      await handle.click();
      await drawer.waitFor({ state: "hidden" });
    }

    await toggle.click();
    await drawer.getByRole("button", { name: "穿过传送门", exact: true }).click();
    await control("title").getByText("穿过传送门", { exact: true }).waitFor();
    assert.equal(await handle.getAttribute("aria-expanded"), "true");
    await drawer.getByRole("button", { name: "主世界的准备", exact: true }).click();
    await graph.locator('[data-preview-quest="ready"]').waitFor();
    await footer.getByRole("button", { name: "使用列表" }).click();
    const modal = control("modal_body");
    await modal.getByRole("button", { name: "返回", exact: true }).click();
    assert.equal(await handle.getAttribute("aria-expanded"), "true");

    await graph.locator('[data-preview-quest="ready"]').click();
    const detail = shell.locator('[data-ui-control^="tzgq_detail_"]');
    await detail.getByRole("button", { name: "返回", exact: true }).click();
    assert.equal(await handle.getAttribute("aria-expanded"), "true");
    await footer.getByRole("button", { name: "下一页", exact: true }).click();
    await footer.getByRole("button", { name: "上一页", exact: true }).waitFor();
    await footer.getByRole("button", { name: "上一页", exact: true }).click();
    await graph.locator('[data-preview-quest="ready"]').waitFor();
    assert.equal(await handle.getAttribute("aria-expanded"), "true");

    const title = control("title");
    assert.equal((await title.textContent()).trim(), "主世界的准备");
    const close = shell.getByRole("button", { name: "关闭", exact: true });
    const icon = control("close_icon");
    assert.equal(await icon.getAttribute("data-texture"), "textures/ui/close_button_default_light");
    await icon.locator("img").evaluate(img => img.decode());
    const [frame, hit, glyph] = await Promise.all([control("shell"), close, icon].map(node => node.boundingBox()));
    assert.ok(hit.x > frame.x + frame.width * 0.9 && hit.x + hit.width <= frame.x + frame.width);
    assert.ok(hit.y >= frame.y && hit.y + hit.height <= g.y + 0.5);
    assert.ok(glyph.x >= hit.x && glyph.x + glyph.width <= hit.x + hit.width);
    await close.hover();
    assert.equal(await close.locator(".json-ui-button-hover").evaluate(node => getComputedStyle(node).opacity), "1");
    await close.click();
    await handle.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "重新打开任务书", exact: true }).click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");

    await page.locator("label").filter({ hasText: "目标设备" }).locator("select").selectOption("phone");
    await footer.locator('button').first().waitFor();
    await page.getByText("校对工具", { exact: true }).click();
    await page.getByLabel("屏幕模拟").selectOption("phone");
    assert.ok(await control("shell").evaluate(element => {
      const book = element.getBoundingClientRect();
      const screen = element.closest(".simulated-screen").getBoundingClientRect();
      return book.width <= screen.width && book.height <= screen.height;
    }));
    await footer.getByRole("button", { name: "下一页", exact: true }).click();
    await footer.getByRole("button", { name: "上一页", exact: true }).waitFor();
    const port = control("graph_port");
    await port.locator("[data-preview-quest]").first().waitFor({ state: "attached" });
    assert.ok(await port.evaluate(element => {
      element.scrollTop = 24;
      return element.scrollTop > 0;
    }));
    const visibleQuests = await port.locator("[data-preview-quest]").evaluateAll(nodes => nodes.flatMap(node => {
      const box = node.getBoundingClientRect();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      return document.elementFromPoint(x, y) === node ? [{ x, y }] : [];
    }));
    assert.ok(visibleQuests.length > 0);
    await footer.getByRole("button", { name: "使用列表" }).click();
    await modal.getByRole("button", { name: "返回", exact: true }).waitFor();
    const shield = control("modal_shield");
    assert.equal(await shield.locator('[data-texture="textures/ui/Black"]').evaluate(node => getComputedStyle(node).opacity), "0.6");
    const covered = await shield.evaluate((element, points) =>
      points.find(({ x, y }) => document.elementFromPoint(x, y) === element), visibleQuests);
    assert.ok(covered);
    assert.ok(await port.locator("[data-preview-quest]").count() > 0);
    await page.mouse.click(covered.x, covered.y);
    assert.equal(await detail.count(), 0);
    await modal.getByRole("button", { name: "返回", exact: true }).click();
    await page.mouse.click(covered.x, covered.y);
    await detail.waitFor();
    await detail.getByRole("button", { name: "返回", exact: true }).click();
    await page.setViewportSize({ width: 760, height: 900 });
    await assertClosedHandle();
  } catch (error) {
    if (process.env.GITHUB_ACTIONS) {
      console.error("::error file=tests/browser/btb-skin.mjs::" + String(error.stack).slice(0, 900).replaceAll("\n", "%0A"));
    }
    throw error;
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
