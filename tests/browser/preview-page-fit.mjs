import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const skin of ["btb", "adrift"]) for (const kind of ["desktop", "phone"]) {
    const phone = kind === "phone";
    // At the width guide the desktop book is 512 x 280. Phone uses 360 x 170.
    // The exported graph sits inside both borders of the shade.
    const border = skin === "btb" ? 3 : 1;
    const width = (phone ? 360 : 512) - 2 * border;
    const height = (phone ? 170 : 280) - 2 * border;
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => localStorage.setItem("btb.tour.v1.seen", "1"));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    for (const extra of [0, 50]) {
      const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
      backup.skinId = skin;
      backup.bookTarget = { kind };
      const trail = backup.config.campaigns[0];
      const layout = trail.chapters[0].pages[1];
      Object.assign(layout, { width: width + extra, height });
      backup.view.pageId = layout.id;
      for (const quest of trail.quests.filter(q => q.pageId === layout.id)) {
        quest.x = Math.round(20 + (quest.x - 32) * (width - 40) / 364);
        quest.y = Math.round(20 + (quest.y - 40) * (height - 40) / 135);
        if (phone) quest.frameSize = 22;
      }
      await page.locator(".file-menu summary").click();
      await page.getByRole("button", { name: "导入备份" }).click();
      const dialog = page.getByRole("dialog", { name: "导入备份" });
      await dialog.locator("input[type=file]").setInputFiles({
        name: "guide.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
      });
      await dialog.getByRole("button", { name: "导入", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "编辑", exact: true }).click();
      await page.locator(`[data-canvas-x="${width}"]`).waitFor({ state: "attached" });
      await page.locator(`.quest-page-boundary[width="${width + extra}"][height="${height}"]`).waitFor({ state: "attached" });
      await page.getByRole("button", { name: "玩家视角", exact: true }).click();
      const port = page.locator(".tzgq-canvas.preview-game-port");
      await port.locator('[data-preview-quest="demo_1_1"]').waitFor();
      await page.mouse.move(2, 2);
      const measure = () => port.evaluate(el => {
        const layer = el.querySelector('[data-ui-control="page_layer"]');
        const box = el.getBoundingClientRect(), content = layer.getBoundingClientRect();
        return {
          pageWidth: layer.offsetWidth, pageHeight: layer.offsetHeight,
          width: el.clientWidth, height: el.clientHeight, scrollWidth: el.scrollWidth,
          scrollHeight: el.scrollHeight, x: el.scrollLeft, y: el.scrollTop,
          left: content.left - box.left, top: content.top - box.top, scale: box.width / el.clientWidth };
      });
      const initial = await measure();
      const label = `${skin} ${kind} +${extra}`;
      const bars = page.locator(".tzgq-canvas + .preview-scroll-frame");
      const thumbs = bars.locator(".game-thumb");
      if (extra) await thumbs.waitFor();
      assert.deepEqual([initial.width, initial.height], [width, height], label);
      assert.deepEqual([initial.pageWidth, initial.pageHeight], [width + extra, height], label);
      assert.equal(initial.scrollWidth, initial.pageWidth, label);
      assert.equal(initial.scrollHeight, height, label);
      assert.deepEqual([initial.x, initial.y, initial.left, initial.top], [0, 0, 0, 0], label);
      assert.equal(await thumbs.count(), extra ? 1 : 0, label);
      assert.equal(await bars.locator('[data-axis="y"]').count(), 0, label);
      if (!extra && process.env.FIT_SHOTS) {
        await page.screenshot({ path: `${process.env.FIT_SHOTS}/${skin}${kind}-after.png` });
      }
      await port.hover();
      await page.mouse.wheel(600, 0);
      await page.mouse.wheel(0, 600);
      if (extra) await page.waitForFunction(distance =>
        document.querySelector(".tzgq-canvas").scrollLeft === distance, extra);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const end = await measure();
      assert.deepEqual([end.x, end.y], [extra, 0], label);
      assert.ok(Math.abs(end.left + extra * initial.scale) < 0.01, label);
      assert.equal(end.top, 0, label);
      console.log(label, initial.width, initial.height, "range", end.x, end.y);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
