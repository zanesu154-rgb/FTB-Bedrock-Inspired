import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

// docs/spec/chapter-sidebar.md §4–5: groups in the editor tree and in the previewed sidebar.
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const { port } = server.httpServer.address();
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1500, height: 900 } });
    page.setDefaultTimeout(10000);
    page.on("dialog", dialog => dialog.accept("支线任务"));
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${port}${base}`);
    await page.locator('[data-quest="ready"] svg').first().waitFor();
    const tree = page.locator(".editor-tree");
    await tree.locator(".tree-entry", { hasText: "穿过传送门" }).first().click();
    await page.getByRole("combobox", { name: "分组" }).selectOption("+");
    const group = tree.getByRole("button", { name: "支线任务" });
    await group.waitFor();
    // The chapter now sits under the group; folding the tree node hides it there only.
    await group.click();
    assert.equal(await tree.locator(".tree-entry", { hasText: "穿过传送门" }).count(), 0);
    await group.click();
    await tree.locator(".tree-entry", { hasText: "穿过传送门" }).first().waitFor();

    await tree.locator(".tree-entry", { hasText: "主世界的准备" }).first().click();
    await page.getByRole("button", { name: "玩家视角" }).click();
    const shell = page.locator(".package-shell");
    const portal = shell.getByRole("button", { name: "穿过传送门" });
    await portal.waitFor();
    await shell.locator('[data-ui-control="group_row"] button').first().click();
    await portal.waitFor({ state: "hidden" });
    await shell.locator('[data-ui-control="group_row"] button').first().click();
    await portal.waitFor();

    // Deleting the group puts the chapter back among the ungrouped ones.
    await page.getByRole("button", { name: "编辑", exact: true }).click();
    await group.click({ button: "right" });
    await page.getByRole("menuitem", { name: "删除分组" }).click();
    await group.waitFor({ state: "hidden" });
    await tree.locator(".tree-entry", { hasText: "穿过传送门" }).first().waitFor();
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
