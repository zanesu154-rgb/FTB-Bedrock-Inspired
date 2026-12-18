import { skipStartupDialogs } from "./helpers/startup.mjs";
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
    await page.getByRole("button", { name: "皮肤", exact: true }).click();
    await page.locator("label").filter({ hasText: "目标设备" }).locator("select").selectOption("phone");
    await page.getByText("layout_demo", { exact: true }).first().click();
    const stage = page.locator(".quest-map-stage");
    const scroll = () => stage.evaluate(node => [node.scrollLeft, node.scrollTop]);
    const start = await scroll();
    await stage.dispatchEvent("wheel", { deltaY: 30, cancelable: true });
    const vertical = await scroll();
    assert.ok(vertical[1] > start[1]);
    assert.equal(vertical[0], start[0]);
    await stage.dispatchEvent("wheel", { shiftKey: true, deltaY: 45, cancelable: true });
    const horizontal = await scroll();
    assert.ok(horizontal[0] > vertical[0]);
    assert.equal(horizontal[1], vertical[1]);
    const bounds = await stage.boundingBox();
    const mouse = { clientX: bounds.x + bounds.width / 2, clientY: bounds.y + bounds.height / 2 };
    const svg = stage.locator("svg.quest-map-svg");
    const shell = page.locator(".package-shell");
    const measure = async () => {
      const frame = await shell.boundingBox();
      const graph = await svg.evaluate((node, { clientX, clientY }) => {
        const matrix = node.getScreenCTM();
        const cursor = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
        const [a, b] = [...node.querySelectorAll("[data-quest]")].slice(0, 2)
          .map(quest => new DOMPoint().matrixTransform(quest.getScreenCTM()));
        return { x: cursor.x, y: cursor.y, distance: Math.hypot(a.x - b.x, a.y - b.y) };
      }, mouse);
      return { frame, ...graph };
    };
    const before = await measure();
    await stage.dispatchEvent("wheel", { ...mouse, ctrlKey: true, deltaY: -70, cancelable: true });
    const after = await measure();
    assert.deepEqual(after.frame, before.frame);
    assert.ok(Math.abs(after.distance / before.distance - Math.exp(0.14)) < 0.01);
    assert.ok(Math.abs(after.x - before.x) < 1 && Math.abs(after.y - before.y) < 1);
    const reset = page.getByTitle("恢复到 100%");
    assert.equal(await reset.textContent(), "115%");
    await reset.click();
    assert.equal(await reset.textContent(), "100%");
    // Return to known nodes, then test that Shift is intercepted by resize and not by scrolling.
    await page.getByText("route", { exact: true }).first().click();
    const node = stage.locator('[data-quest="ready"]');
    await node.click();
    const oldTransform = await node.getAttribute("transform");
    const selectedScroll = await scroll();
    await stage.dispatchEvent("wheel", { shiftKey: true, deltaX: -100, cancelable: true });
    assert.notEqual(await node.getAttribute("transform"), oldTransform);
    assert.deepEqual(await scroll(), selectedScroll);
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
