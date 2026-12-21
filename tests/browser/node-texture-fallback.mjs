import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage();
  await skipStartupDialogs(page);
  await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
  await page.addInitScript(() => {
    for (const prototype of [SVGImageElement.prototype, HTMLImageElement.prototype]) {
      const decode = prototype.decode;
      prototype.decode = function () {
        if (this.closest('[data-ui-control="icon"]')?.parentElement.querySelector('[data-preview-quest="ready"]')) {
          window.failedTexture = true;
          return Promise.reject(new Error("Broken node icon"));
        }
        return decode.call(this);
      };
    }
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.waitForFunction(() => {
    const nodes = document.querySelectorAll(".quest-map-svg [data-quest]");
    return window.failedTexture && nodes.length === 3 && Array.from(nodes).every(node =>
      [".node-frame", ".node-icon"].every(selector =>
        node.querySelector(selector)?.getAttribute("opacity") === (node.dataset.quest === "ready" ? null : "0")));
  }, undefined, { timeout: 10000 });
} finally {
  await browser.close();
  server.httpServer.close();
}
