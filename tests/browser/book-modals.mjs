import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${port}${base}`);
    await page.getByText("主世界的准备", { exact: true }).first().click();
    const titleField = page.getByRole("textbox", { name: "章节名称" });
    await titleField.fill("第肆章：踏破凌霄");
    await titleField.press("Tab");
    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    const chapter = page.locator(".package-chapter").filter({ has: page.getByRole("button", { name: "第肆章：踏破凌霄" }) });
    // One line per chapter (chapter-sidebar.md); about eight Chinese characters fit.
    const lines = chapter.locator('[data-ui-control="caption"], [data-ui-control="caption_current"]');
    assert.equal((await lines.allTextContents()).join(""), "第肆章：踏破凌霄");
    assert.ok(await lines.evaluateAll(nodes => nodes.every(node => {
      const parent = node.closest(".package-chapter").getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      return rect.right <= parent.right + 0.5 && rect.bottom <= parent.bottom + 0.5 &&
        node.firstElementChild.scrollWidth <= node.firstElementChild.clientWidth + 1;
    })));

    const shell = page.locator(".package-shell");
    const modal = shell.locator('[data-ui-control="modal_body"]');
    const footer = shell.locator('[data-ui-control="footer"]');

    const checkHeading = async () => {
      const heading = modal.locator('[data-ui-control="modal_title"] .json-ui-label-text');
      await heading.waitFor();
      const frame = modal.locator('[data-ui-control="frame"]');
      const info = await heading.evaluate(element => {
        const control = element.parentElement;
        const bounds = element.getBoundingClientRect();
        const scale = bounds.height / Number.parseFloat(getComputedStyle(element).lineHeight);
        return { scale, font: getComputedStyle(element).fontSize, margin: getComputedStyle(control).marginTop };
      });
      const [title, body] = await Promise.all([heading.boundingBox(), frame.boundingBox()]);
      assert.ok(title && body && info.scale > 0);
      assert.equal(info.font, "8px");
      assert.equal(info.margin, "0px");
      assert.ok(title.y >= body.y - 0.5 && (title.y + title.height - body.y) / info.scale <= 23);
      const firstRow = modal.locator('[data-ui-control="modal_button_0"], [data-ui-control="modal_message"]').first();
      const row = await firstRow.boundingBox();
      assert.ok(row && title.y + title.height <= row.y + 0.5);
    };

    await shell.locator("[data-preview-quest]").first().waitFor();
    await footer.getByRole("button", { name: "切换系列" }).click();
    await checkHeading();
    await modal.getByRole("button", { name: /巡林小队/ }).click();
    await modal.getByText("请联系管理员分配队伍。").waitFor();
    await modal.getByRole("button", { name: "返回", exact: true }).click();
    await modal.getByRole("button", { name: /巡林小队/ }).waitFor();
    await modal.getByRole("button", { name: "返回", exact: true }).click();

    await footer.getByRole("button", { name: "任务列表" }).click();
    await checkHeading();
    const rows = modal.locator('[data-ui-control^="modal_button_"]:not([data-ui-control="modal_button_8"]):not([data-ui-control="modal_button_9"]):not([data-ui-control="modal_button_10"])');
    await rows.last().waitFor();
    assert.equal(await rows.count(), 8);
    const first = await rows.first().textContent();
    await modal.getByRole("button", { name: "下一页" }).click();
    assert.notEqual(await rows.first().textContent(), first);
    await rows.first().getByRole("button").click();
    await modal.waitFor({ state: "hidden" });
    const detail = shell.locator('[data-ui-control^="tzgq_detail_"]');
    await detail.locator('[data-ui-control="description_scroll"]').waitFor();
    await detail.getByRole("button", { name: "返回", exact: true }).click();
    await modal.getByRole("button", { name: "上一页" }).waitFor();
    await modal.getByRole("button", { name: "返回", exact: true }).click();

    await footer.getByRole("button", { name: "全部领取" }).click();
    await checkHeading();
    await modal.getByRole("button", { name: "确认", exact: true }).click();
    await modal.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "外观", exact: true }).click();
    await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("btb");
    const toggle = shell.locator('[data-ui-control="btb_drawer_toggle"]');
    const drawer = shell.locator('[data-ui-control="btb_drawer"]');
    const graph = shell.locator('[data-ui-control="graph"]');
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    const proof = page.getByText("校对工具", { exact: true });
    await proof.click();
    const presets = page.getByLabel("屏幕模拟");
    for (const [resolution, ratio] of [["1920x1080", 16 / 9], ["2340x1080", 19.5 / 9], ["1440x1080", 4 / 3]]) {
      await presets.selectOption(resolution);
      const screen = await page.locator(".simulated-screen").boundingBox();
      assert.equal(await shell.locator('[data-ui-control="btb_fullscreen"]').count(), 0);
      const scene = await shell.boundingBox();
      assert.ok(screen && scene && Math.abs(screen.width / screen.height - ratio) < 0.01);
      assert.ok(Math.abs(scene.width - screen.width) < 1 && Math.abs(scene.height - screen.height) < 1);
      const graphLayout = () => graph.evaluate(node => {
        // Compare the geometry assigned by the UI renderer, independent of focus and visibility.
        const { left, top, width, height } = node.style;
        return [left, top, width, height].map(Number.parseFloat);
      });
      const graphBefore = await graphLayout();
      assert.ok(graphBefore[2] > 0 && graphBefore[3] > 0);
      await toggle.focus();
      await toggle.press("Enter");
      await drawer.waitFor();
      assert.deepEqual(await graphLayout(), graphBefore);
      assert.equal(await modal.count(), 0);
      await shell.locator('[data-ui-control="btb_drawer_toggle_close"]').click();
      await drawer.waitFor({ state: "hidden" });
    }
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
