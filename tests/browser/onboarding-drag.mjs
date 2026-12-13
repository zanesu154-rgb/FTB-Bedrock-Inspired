import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
try {
  const page = await browser.newPage({
    locale: "en-US",
    viewport: { width: 1480, height: 900 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(12000);
  await page.goto(url);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Start").click();
  await page.locator(".tour-chapter").nth(3).click();
  await page.locator('[data-step="add"][data-stage="practice"]').waitFor();
  await page.locator('[data-active="canvas"]').waitFor();
  await button("Skip practice").click();
  const frame = page.locator(".tour-dialog iframe");
  const child = page.frameLocator(".tour-dialog iframe");
  const node = child.locator('[data-tour="link-source"]');
  await page.locator('[data-active="link-source"]').waitFor();
  // Leave room for a genuine pointer exit in the parent document.
  await frame.evaluate((el) => (el.style.transform = "translate(20px, 10px) scale(.93)"));
  // The same target is reused across replays. Wait for the *new* practice
  // session and its generated preview, then measure after frame transforms.
  let previousEpoch = -1;
  for (const mode of ["outside", "lost", "cancel", "leave"]) {
    await page.waitForFunction((previous) => {
      const doc = document.querySelector(".tour-dialog iframe").contentDocument;
      const epoch = Number(doc.querySelector('[data-demo-step="drag"]')?.dataset.tourEpoch);
      const hole = document.querySelector('[data-active="link-source"]');
      return (
        epoch > previous &&
        hole &&
        doc.querySelector('[data-tour-fresh="true"]') &&
        document.querySelector('[data-step="drag"][data-stage="practice"]')
      );
    }, previousEpoch);
    previousEpoch = await child.locator("[data-demo-step]").evaluate((el) => Number(el.dataset.tourEpoch));
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    const rect = await node.boundingBox(),
      x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    const hole = await page.locator(".tour-hole").boundingBox();
    assert.ok(Math.abs(hole.x - rect.x) < 2 && Math.abs(hole.y - rect.y) < 2);
    await node.evaluate((el) =>
      el.addEventListener("pointerdown", (e) => (el.dataset.pointer = e.pointerId), { once: true }),
    );
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 85, y + 45, { steps: 6 });
    await child.locator(".drag-coordinates").waitFor();
    assert.ok(x + 85 > hole.x + hole.width);
    if (mode === "leave") await page.mouse.move(2, 2, { steps: 4 });
    if (mode === "lost") await node.evaluate((el) => el.releasePointerCapture(+el.dataset.pointer));
    if (mode === "cancel")
      await node.evaluate((el) =>
        el.dispatchEvent(new PointerEvent("pointercancel", { pointerId: +el.dataset.pointer, bubbles: true })),
      );
    if (mode !== "outside") {
      await page.mouse.move(x + 60, y);
      await child.locator(".drag-coordinates").waitFor({ state: "detached" });
    }
    await page.mouse.up();
    await child.locator(".drag-coordinates").waitFor({ state: "detached" });
    assert.equal(await node.evaluate((el) => el.hasPointerCapture(+el.dataset.pointer)), false);
    const released = await node.boundingBox();
    await page.mouse.move(x + 150, y + 20, { steps: 7 });
    assert.deepEqual(await node.boundingBox(), released, mode);
    if (mode !== "leave") await button("Hint").click();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
