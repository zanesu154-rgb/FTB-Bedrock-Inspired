import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
let hold = false;
let resume;
const server = await preview({
  base,
  plugins: [
    {
      name: "stall-later-tour-pages",
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (!hold || !req.url.endsWith("/tour/art.ndjson")) return next();
          const rows = readFileSync("dist/tour/art.ndjson", "utf8").split("\n");
          res.setHeader("Content-Type", "application/x-ndjson");
          res.write(rows.splice(0, 2).join("\n") + "\n");
          resume = () => res.end(rows.join("\n"));
        });
      },
    },
  ],
  preview: { host: "127.0.0.1", port: 0 },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const slow of [false, true]) {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1536, height: 950 } });
    const requests = [];
    page.on("request", (request) => {
      if (request.frame() !== page.mainFrame() && request.url().startsWith("http")) requests.push(request.url());
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator(".tour-dialog").getByRole("button", { name: "开始", exact: true }).click();
    const first = page.locator(".tour-chapter").first();
    await first.waitFor();
    if (slow) {
      const session = await page.context().newCDPSession(page);
      await session.send("Network.enable");
      await session.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 150,
        downloadThroughput: 750000,
        uploadThroughput: 750000,
      });
      await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    const start = Date.now();
    await first.click();
    await page.waitForFunction(() => {
      const doc = document.querySelector(".tour-dialog iframe")?.contentDocument;
      return (
        !!document.querySelector('.tour-bubble[data-step="page"][data-waiting="false"]') &&
        !!doc?.querySelector('[data-tour-ready="true"] [data-quest] image.node-icon')
      );
    });
    const elapsed = Date.now() - start;
    // The full list follows in the background for the pickers. No picture may be fetched one by one.
    const lists = requests.filter((url) => url.endsWith("/editor-art/index.json"));
    assert.ok(lists.length <= 1, "the list is read once");
    const art = requests.filter((url) => url.includes("/editor-art/") && !lists.includes(url));
    console.log({ slow, elapsed, requests: requests.length, art: art.length });
    assert.equal(requests.filter((url) => url.endsWith("/tour/art.ndjson")).length, 1);
    assert.deepEqual(art, []);
    assert.ok(requests.length < 20, requests.join("\n"));
    if (slow) assert.ok(elapsed < 4000, "Throttled tour took " + elapsed + "ms");
    await page.close();
  }
  // Hold the rest of the stream: the first page can start, but switching
  // pages must show a local indicator until the next group's bytes arrive.
  hold = true;
  const page = await browser.newPage({
    locale: "zh-CN",
    viewport: { width: 1536, height: 950 },
    reducedMotion: "reduce",
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator(".tour-dialog").getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".tour-chapter").first().click();
  const frame = page.frameLocator(".tour-dialog iframe");
  await page.locator('[data-step="page"][data-stage="demo"]').waitFor({ timeout: 8000 });
  await frame.locator("[data-tour-page-loading]").waitFor({ timeout: 8000 });
  assert.equal(await page.locator(".tour-bubble").getAttribute("data-stage"), "demo");
  resume();
  await frame.locator('[data-tour-ready="true"] [data-quest]').first().waitFor();
  await page.locator('[data-step="page"][data-stage="practice"]').waitFor();
  await page.close();
} finally {
  await browser.close();
  await server.close();
}
