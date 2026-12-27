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
    const [frame, left, canvas, right] = [await shell.boundingBox(), await box("side_chapters"), await box("canvas_shade"), await box("side_tools")];
    near(left.x, frame.x, "The chapters start at the edge");
    near(canvas.x, left.x + left.width, "The canvas follows the chapters");
    near(right.x, canvas.x + canvas.width - right.width / 18, "The tools follow the canvas");
    near(right.x + right.width, frame.x + frame.width, "The tools end at the edge");
    for (const column of [left, canvas, right]) near(column.height, frame.height, "Every column is as high as the book");
  };
  await columns();
  await shot("edit");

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

  // Only the paper fades.
  const slider = page.locator("[data-glass]");
  await slider.fill("50"); await slider.press("Shift");
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.package-viewport:not([inert]) [data-ui-control="canvas_shade"]')).opacity === "0.5");
  for (const name of ["side_chapters", "side_tools", "canvas_grid"]) assert.equal(await part(name).evaluate(node => getComputedStyle(node).opacity), "1", name);
  await shot("glass");
  await slider.fill("0"); await slider.press("Shift");

  // The board keeps the columns, with its own tools.
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.locator("#tree-panel").getByRole("button", { name: "悬赏榜", exact: true }).click();
  await page.getByRole("button", { name: "启用悬赏榜" }).click();
  await page.locator("label").filter({ hasText: "刷新悬赏花费" }).locator("select").selectOption("item");
  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  await part("reroll").waitFor();
  await columns();
  const reroll = part("reroll").getByRole("button").first();
  await reroll.hover();
  await page.waitForTimeout(300);
  await shot("board");
  assert.ok((await box("reputation")).x + (await box("reputation")).width <= (await box("canvas_shade")).x);
  assert.deepEqual(errors, []);
} finally { await browser.close(); await server.close(); }
