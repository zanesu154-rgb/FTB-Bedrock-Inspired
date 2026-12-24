import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 } });
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const stage = page.locator(".quest-map-stage");
  const svg = stage.locator(".quest-map-svg");
  const boundary = svg.locator(".quest-page-boundary");
  const handles = svg.locator("[data-page-resize]");
  const dimensions = svg.locator("[data-page-dimensions]");
  await handles.first().waitFor();
  assert.equal(await handles.count(), 8);
  assert.equal(await dimensions.count(), 0);
  const initial = await handles.first().boundingBox();
  assert.ok(Math.abs(initial.width - 6) < 0.15 && Math.abs(initial.height - 6) < 0.15);
  // At 1920×1080 the complete desktop shell fits at GUI ×3, including the sidebar and padding.
  const shell = page.locator(".package-shell");
  const initialGuiScale = await shell.getAttribute("data-package-scale");
  assert.equal(initialGuiScale, "3");
  const resizeRight = async (distance, expected, limited = false) => {
    const beforeWidth = Number(await boundary.getAttribute("width"));
    const beforeZoom = await page.getByTitle("恢复到 100%").textContent();
    const beforeScroll = await stage.evaluate(node => [node.scrollLeft, node.scrollTop]);
    const [start, end] = await svg.evaluate((node, { width, distance }) => {
      const height = Number(node.querySelector(".quest-page-boundary").getAttribute("height"));
      return [new DOMPoint(width, height / 2), new DOMPoint(width + distance, height / 2)]
        .map(point => point.matrixTransform(node.getScreenCTM()).toJSON());
    }, { width: beforeWidth, distance });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 5 });
    if (limited) {
      assert.equal(Number(await boundary.getAttribute("width")), expected);
      assert.equal(await svg.locator("[data-page-dimensions].page-size-limited").count(), 1);
    }
    await page.mouse.up();
    assert.ok(Math.abs(Number(await boundary.getAttribute("width")) - expected) <= 1);
    assert.equal(await page.getByTitle("恢复到 100%").textContent(), beforeZoom);
    assert.deepEqual(await stage.evaluate(node => [node.scrollLeft, node.scrollTop]), beforeScroll);
  };
  await resizeRight(36, 194);
  await resizeRight(46, 240);
  await resizeRight(350, 510);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  const desktopRect = await stage.boundingBox();
  for (let i = 0; i < 3; i++) await stage.dispatchEvent("wheel", { deltaY: 900, ctrlKey: true, cancelable: true,
    clientX: desktopRect.x + desktopRect.width / 2, clientY: desktopRect.y + desktopRect.height / 2 });
  assert.equal(await page.getByTitle("恢复到 100%").textContent(), "25%");
  assert.ok(await svg.evaluate(node => {
    const { x, y, width, height } = node.viewBox.baseVal;
    const lines = [...node.querySelectorAll(".page-warning-line:not(.page-phone-line)")];
    const near = (line, name, value) => Math.abs(Number(line.getAttribute(name)) - value) < 0.01;
    return lines.length === 3 &&
      lines.slice(0, 2).every(line => near(line, "y1", y) && near(line, "y2", y + height)) &&
      lines.slice(2).every(line => near(line, "x1", x) && near(line, "x2", x + width));
  }));
  const guideSpan = async () => svg.locator(".page-warning-line:not(.page-phone-line)").evaluateAll(lines => {
    const xs = lines.slice(0, 2).map(line => Number(line.getAttribute("x1")));
    return xs[1] - xs[0];
  });
  const spanBefore = await guideSpan();
  await resizeRight(80, 238);
  assert.equal(await guideSpan(), spanBefore);
  await page.keyboard.press("Control+z");
  const beforeBottomHeight = Number(await boundary.getAttribute("height"));
  const [bottomStart, bottomEnd] = await svg.evaluate((node, distance) => {
    const rect = node.querySelector(".quest-page-boundary");
    const width = Number(rect.getAttribute("width"));
    const height = Number(rect.getAttribute("height"));
    return [new DOMPoint(width / 2, height), new DOMPoint(width / 2, height + distance)]
      .map(point => point.matrixTransform(node.getScreenCTM()).toJSON());
  }, 300);
  await page.mouse.move(bottomStart.x, bottomStart.y);
  await page.mouse.down();
  await page.mouse.move(bottomEnd.x, bottomEnd.y, { steps: 5 });
  assert.equal(await svg.locator("[data-page-dimensions].page-size-limited").count(), 0);
  await page.mouse.up();
  assert.ok(Number(await boundary.getAttribute("height")) >= beforeBottomHeight + 290);
  await page.keyboard.press("Control+z");
  await page.getByTitle("恢复到 100%").click();
  const width = Number(await boundary.getAttribute("width"));
  const height = Number(await boundary.getAttribute("height"));
  const position = await svg.locator('[data-quest="ready"]').getAttribute("transform");
  const [start, end] = await svg.evaluate(node => [new DOMPoint(0, 0), new DOMPoint(-20, -50)]
    .map(point => point.matrixTransform(node.getScreenCTM()).toJSON()));
  await page.mouse.move(start.x, start.y);
  await dimensions.waitFor();
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  const quest = svg.locator('[data-quest="ready"]');
  const before = await quest.boundingBox();
  const handleBefore = await handles.first().boundingBox();
  await page.mouse.up();
  const after = await quest.boundingBox();
  const handleAfter = await handles.first().boundingBox();
  assert.ok(Math.abs(handleAfter.x - handleBefore.x) < 1 && Math.abs(handleAfter.y - handleBefore.y) < 1);
  assert.equal(await shell.getAttribute("data-package-scale"), initialGuiScale);
  const manualDrift = Math.max(Math.abs(before.x - after.x), Math.abs(before.y - after.y));
  assert.ok(manualDrift < 1, JSON.stringify({ before, after }));
  assert.ok(Math.abs(Number(await boundary.getAttribute("width")) - width - 20) <= 1);
  assert.ok(Math.abs(Number(await boundary.getAttribute("height")) - height - 50) <= 1);
  assert.notEqual(await svg.locator('[data-quest="ready"]').getAttribute("transform"), position);
  await page.keyboard.press("Control+z");
  assert.equal(Number(await boundary.getAttribute("width")), width);
  assert.equal(await svg.locator('[data-quest="ready"]').getAttribute("transform"), position);
  const [nodeStart, nodeEnd] = await quest.evaluate(node => {
    const matrix = node.getScreenCTM();
    return [new DOMPoint(17, 17), new DOMPoint(-53, -58)].map(point => point.matrixTransform(matrix).toJSON());
  });
  await page.mouse.move(nodeStart.x, nodeStart.y);
  await page.mouse.down();
  await page.mouse.move(nodeEnd.x, nodeEnd.y, { steps: 5 });
  const beforeAutoExpand = await quest.boundingBox();
  await page.mouse.up();
  const afterAutoExpand = await quest.boundingBox();
  assert.ok(Number(await boundary.getAttribute("height")) > height);
  const autoDrift = Math.max(Math.abs(beforeAutoExpand.x - afterAutoExpand.x), Math.abs(beforeAutoExpand.y - afterAutoExpand.y));
  assert.ok(autoDrift < 1, JSON.stringify({ beforeAutoExpand, afterAutoExpand }));
  console.log(`Page expansion screen drift: manual ${manualDrift.toFixed(2)}px, automatic ${autoDrift.toFixed(2)}px`);
  await page.keyboard.press("Control+z");

  await page.getByRole("button", { name: "外观", exact: true }).click();
  await page.locator("label").filter({ hasText: "目标设备" }).locator("select").selectOption("phone");
  await resizeRight(40, 198);
  await resizeRight(260, 358);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  const rect = await stage.boundingBox();
  for (let i = 0; i < 2; i++) await stage.dispatchEvent("wheel", { deltaY: 229, ctrlKey: true, cancelable: true,
    clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2 });
  assert.equal(await page.getByTitle("恢复到 100%").textContent(), "40%");
  const zoomed = await handles.first().boundingBox();
  assert.ok(Math.abs(zoomed.width - 6) < 0.15 && Math.abs(zoomed.height - 6) < 0.15);
  assert.ok(await svg.evaluate(node => {
    const { x, y, width, height } = node.viewBox.baseVal;
    const lines = [...node.querySelectorAll(".page-warning-line:not(.page-phone-line)")];
    const near = (line, name, value) => Math.abs(Number(line.getAttribute(name)) - value) < 0.01;
    return x < 0 && y < 0 && lines.length === 3 &&
      lines.slice(0, 2).every(line => near(line, "y1", y) && near(line, "y2", y + height)) &&
      lines.slice(2).every(line => near(line, "x1", x) && near(line, "x2", x + width));
  }));
  const headingLabel = page.locator(".phone-width-header");
  await stage.evaluate(node => { node.scrollLeft = 0; });
  await headingLabel.waitFor();
  await stage.evaluate(node => { node.scrollLeft = node.scrollWidth; node.scrollTop += 30; });
  const guide = stage.locator(".phone-width-label");
  await guide.waitFor();
  const guideRect = await guide.boundingBox();
  const viewRect = await stage.boundingBox();
  const guideLine = await svg.locator(".page-warning-line").nth(1).boundingBox();
  assert.ok(guideRect.x >= viewRect.x && guideRect.x >= guideLine.x);
  assert.ok(Math.abs(guideRect.y - viewRect.y) < 5);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
