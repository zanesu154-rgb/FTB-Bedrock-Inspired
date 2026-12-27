import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// The Blueprint skin: chapters, canvas and tools side by side (docs/spec/blueprint-skin.md).
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  const shell = page.locator(".package-viewport:not([inert]) .package-shell");
  const shot = async name => { if (process.env.BOARD_SHOTS) await page.screenshot({ path: `${process.env.BOARD_SHOTS}/blueprint-${name}.png` }); };
  const part = name => shell.locator(`[data-ui-control="${name}"]`).first();
  const box = name => part(name).boundingBox();
  const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1.5, `${message}: ${a} and ${b}`);

  await page.getByRole("button", { name: "外观", exact: true }).click();
  const skin = page.getByRole("combobox", { name: "皮肤", exact: true });
  await skin.selectOption("blueprint");
  await part("side_tools").waitFor();
  const columns = async () => {
    const [frame, left, canvas, right] = [await shell.boundingBox(), await box("side_chapters"), await box(await part("graph").count() ? "graph" : "inner"), await box("side_tools")];
    const paper = await box("canvas_shade");
    near(paper.width, frame.width, "One sheet of paper lies under the whole book");
    near(left.x, frame.x, "The chapters start at the edge");
    near(canvas.x, left.x + left.width, "The canvas follows the chapters");
    near(right.x, canvas.x + canvas.width, "The tools follow the canvas");
    near(right.x + right.width, frame.x + frame.width, "The tools end at the edge");
    for (const column of [left, canvas, right]) near(column.height, frame.height, "Every column is as high as the book");
  };
  await columns();
  await shot("edit");
  // Another chapter first shows a stand-in for the book. Its chapter list lies above the see-through column too.
  await page.evaluate(() => {
    window.listLayers = new Set();
    const look = () => {
      for (const list of document.querySelectorAll('.package-viewport:not([inert]) [data-ui-control="sidebar_content"]')) window.listLayers.add(getComputedStyle(list).zIndex);
      requestAnimationFrame(look);
    };
    look();
  });
  await shell.getByRole("button", { name: "穿过传送门", exact: true }).click();
  await page.waitForTimeout(1500);
  assert.deepEqual(await page.evaluate(() => [...window.listLayers]), ["3"]);
  await shell.getByRole("button", { name: "主世界的准备", exact: true }).click();
  await page.waitForTimeout(800);

  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await shell.locator('[data-preview-quest="ready"]').waitFor();
  await columns();
  assert.equal(await part("title").count(), 0);
  assert.equal(await part("btb_drawer_toggle").count(), 0);
  await part("canvas_grid").waitFor();
  const tool = name => shell.locator('[data-ui-control="footer"]').getByRole("button", { name, exact: true });
  for (const name of ["关闭", "切换系列", "任务列表", "全部领取"]) assert.equal(await tool(name).count(), 1, name);
  // The name shows beside the tool while the pointer is over it.
  await tool("切换系列").hover();
  const tip = tool("切换系列").locator('[data-ui-control="reward-tooltip"]');
  await tip.waitFor();
  const [tipBox, toolBox] = [await tip.boundingBox(), await tool("切换系列").boundingBox()];
  assert.ok(tipBox.x + tipBox.width <= toolBox.x + 1);
  // The frame around the tool is centred on its icon.
  const [frameBox, iconBox] = [await tool("切换系列").locator('[data-ui-control="surface"]').boundingBox(), await tool("切换系列").locator("xpath=..").locator('[data-ui-control="tool"]').boundingBox()];
  near(frameBox.x + frameBox.width / 2, iconBox.x + iconBox.width / 2, "Centred across");
  near(frameBox.y + frameBox.height / 2, iconBox.y + iconBox.height / 2, "Centred down");
  await shot("player");
  await tool("任务列表").click();
  await part("modal_body").waitFor();
  await shot("list");
  await part("modal_body").getByRole("button", { name: "返回", exact: true }).click();
  await part("modal_body").waitFor({ state: "detached" });
  await shell.locator('[data-preview-quest="ready"]').click();
  await part("paper_grid").waitFor();
  await page.waitForTimeout(300);
  await shot("detail");
  await part("body").getByRole("button", { name: "返回", exact: true }).click();

  // Only the paper fades. This skin lets 15% through from the start, and an author can turn that off.
  const slider = page.locator("[data-glass]");
  assert.equal(await slider.inputValue(), "15");
  await slider.fill("50"); await slider.press("Shift");
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.package-viewport:not([inert]) [data-ui-control="canvas_shade"]')).opacity === "0.5");
  for (const [name, opacity] of [["side_chapters", "0.6"], ["side_tools", "0.75"], ["canvas_grid", "1"]]) assert.equal(await part(name).evaluate(node => getComputedStyle(node).opacity), opacity, name);
  await shot("glass");
  await slider.fill("0"); await slider.press("Shift");
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.package-viewport:not([inert]) [data-ui-control="canvas_shade"]')).opacity === "1");
  assert.equal(await slider.inputValue(), "0");
  await slider.fill("15"); await slider.press("Shift");
  // A book of a fixed size is wrapped in a line.
  const target = page.locator('[data-tour="book-target"]');
  await target.selectOption("desktop");
  await part("outline_left").waitFor();
  await page.waitForTimeout(800);
  const [edge, chapters] = [await box("outline_left"), await box("side_chapters")];
  near(edge.x + edge.width, chapters.x, "The line lies around the book");
  await shot("outline");
  await target.selectOption("full");

  // The board keeps the columns, with its own tools.
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.locator("#tree-panel").getByRole("button", { name: "悬赏榜", exact: true }).click();
  await page.getByRole("button", { name: "启用悬赏榜" }).click();
  // The editor's targets lie on the rows of the left column. A board without a price offers one there.
  const inColumn = async name => {
    const [target, column] = [await shell.locator(`.board-hotspot[aria-label="${name}"]`).first().boundingBox(), await box("side_chapters")];
    assert.ok(target.x > column.x && target.x + target.width < column.x + column.width, `${name} stays in the column`);
    return target;
  };
  await part("side_refresh").waitFor();
  const targets = [];
  for (const name of ["名称", "配置声望解锁", "刷新时间", "刷新悬赏花费"]) targets.push(await inColumn(name));
  targets.forEach((target, index) => { if (index) assert.ok(target.y >= targets[index - 1].y + targets[index - 1].height); });
  await shot("board-edit");
  await page.locator("label").filter({ hasText: "刷新悬赏花费" }).locator("select").selectOption("item");
  await part("side_cost").waitFor();
  await inColumn("刷新悬赏花费");
  await shell.locator('.board-hotspot[aria-label="刷新悬赏花费"]').first().hover();
  await shot("board-edit-cost");
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await part("reroll").waitFor();
  await part("side_cost").waitFor();
  await columns();
  const reroll = part("reroll").getByRole("button").first();
  await reroll.hover();
  await page.waitForTimeout(300);
  await shot("board");
  const [around, sign] = [await part("reroll").locator('[data-ui-control="surface"]').boundingBox(), await part("reroll").locator('[data-ui-control="tool"]').boundingBox()];
  near(around.x + around.width / 2, sign.x + sign.width / 2, "The frame around the refresh tool is centred across");
  near(around.y + around.height / 2, sign.y + sign.height / 2, "The frame around the refresh tool is centred down");
  assert.deepEqual(errors, []);
} finally { await browser.close(); await server.close(); }
