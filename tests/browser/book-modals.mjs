import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ viewport: { width: 1640, height: 1000 } });
    await page.goto(`http://127.0.0.1:${port}${base}`);
    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    const shell = page.locator(".package-shell");
    const modal = shell.locator('[data-ui-control="modal_body"]');
    const footer = shell.locator('[data-ui-control="footer"]');

    await footer.getByRole("button", { name: "切换战役" }).click();
    await modal.getByRole("button", { name: /巡林小队/ }).click();
    await modal.getByText("请联系管理员分配队伍。").waitFor();
    await modal.getByRole("button", { name: "返回", exact: true }).click();
    await modal.getByRole("button", { name: /巡林小队/ }).waitFor();
    await modal.getByRole("button", { name: "返回", exact: true }).click();

    await footer.getByRole("button", { name: "使用列表" }).click();
    const rows = modal.locator('[data-ui-control^="modal_button_"]:not([data-ui-control="modal_button_8"]):not([data-ui-control="modal_button_9"]):not([data-ui-control="modal_button_10"])');
    await rows.last().waitFor();
    assert.equal(await rows.count(), 8);
    const first = await rows.first().textContent();
    await modal.getByRole("button", { name: "下一页" }).click();
    assert.notEqual(await rows.first().textContent(), first);
    await rows.first().getByRole("button").click();
    await modal.waitFor({ state: "hidden" });
    const detail = shell.locator('[data-ui-control^="tzgq_detail_"]');
    await detail.getByRole("button", { name: "返回", exact: true }).click();
    await modal.getByRole("button", { name: "上一页" }).waitFor();
    await modal.getByRole("button", { name: "返回", exact: true }).click();

    await footer.getByRole("button", { name: "全部领取" }).click();
    await modal.getByRole("button", { name: "确认", exact: true }).click();
    await modal.waitFor({ state: "hidden" });
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
