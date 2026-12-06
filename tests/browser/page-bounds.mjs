import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ viewport: { width: 1640, height: 1000 } });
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
  const width = Number(await boundary.getAttribute("width"));
  const height = Number(await boundary.getAttribute("height"));
  const position = await svg.locator('[data-quest="ready"]').getAttribute("transform");
  const [start, end] = await svg.evaluate(node => [new DOMPoint(0, 0), new DOMPoint(-20, -24)]
    .map(point => point.matrixTransform(node.getScreenCTM()).toJSON()));
  await page.mouse.move(start.x, start.y);
  await dimensions.waitFor();
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await page.mouse.up();
  assert.ok(Math.abs(Number(await boundary.getAttribute("width")) - width - 20) <= 1);
  assert.ok(Math.abs(Number(await boundary.getAttribute("height")) - height - 24) <= 1);
  assert.notEqual(await svg.locator('[data-quest="ready"]').getAttribute("transform"), position);
  await page.keyboard.press("Control+z");
  assert.equal(Number(await boundary.getAttribute("width")), width);
  assert.equal(await svg.locator('[data-quest="ready"]').getAttribute("transform"), position);
  await page.getByRole("button", { name: "皮肤", exact: true }).click();
  await page.locator("label").filter({ hasText: "目标设备" }).locator("select").selectOption("phone");
  const rect = await stage.boundingBox();
  for (let i = 0; i < 2; i++) await stage.dispatchEvent("wheel", { deltaY: 229, ctrlKey: true, cancelable: true,
    clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2 });
  assert.equal(await page.getByTitle("恢复到 100%").textContent(), "40%");
  const zoomed = await handles.first().boundingBox();
  assert.ok(Math.abs(zoomed.width - 6) < 0.15 && Math.abs(zoomed.height - 6) < 0.15);
  assert.ok(await svg.evaluate(node => {
    const { x, y, width, height } = node.viewBox.baseVal;
    const lines = [...node.querySelectorAll(".page-warning-line")];
    const near = (line, name, value) => Math.abs(Number(line.getAttribute(name)) - value) < 0.01;
    return x < 0 && y < 0 && lines.length === 3 &&
      lines.slice(0, 2).every(line => near(line, "y1", y) && near(line, "y2", y + height)) &&
      near(lines[2], "x1", x) && near(lines[2], "x2", x + width);
  }));
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
