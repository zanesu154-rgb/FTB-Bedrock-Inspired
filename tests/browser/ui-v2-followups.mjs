import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const dir = "tests/browser/screenshots";
await mkdir(dir, { recursive: true });

async function check(phone) {
  const page = await browser.newPage({ locale: "zh-CN", isMobile: phone, hasTouch: phone,
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 960 } });
  page.setDefaultTimeout(10000);
  const press = el => phone ? el.tap() : el.click();
  const shots = async name => {
    if (!phone) return;
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({colorScheme});
      await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, colorScheme);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: dir + "/follow-" + name + "-" + colorScheme + ".png", animations: "disabled" });
    }
  };
  await skipStartupDialogs(page);
  await page.route("**/editor-art/index.json", route => route.fulfill({json:{blocks:[],items:[]}}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const node = page.locator('[data-quest="ready"] svg').first();
  await node.waitFor();
  if (!phone) await press(node);
  await press(page.locator(phone ? ".issue-dot" : ".issue-count"));
  const first = page.locator(".issues-list button").first();
  await first.waitFor();
  await page.waitForFunction(() => document.activeElement === document.querySelector(".issues-list button"));
  assert.equal(await page.locator(".prop-tabs .on").innerText(), "校验");
  if (phone) assert.equal(await page.locator(".phone-tabs [aria-pressed=true]").innerText(), "章节详情");
  await press(page.locator(".prop-tabs button").first());
  if (!phone) assert.match(await page.locator(".inspector-heading small").innerText(), /ready/);
  await press(page.locator(".prop-tabs").getByRole("button", {name:"语言",exact:true}));
  const labels = page.locator("[data-lang-key] .field-label");
  await labels.first().waitFor();
  await labels.first().evaluate(el => el.scrollIntoView({block:"start"}));
  assert.deepEqual(await labels.evaluateAll(rows => rows.flatMap(row => {
    const button = row.querySelector("[data-copy-lang-key]");
    const label = row.querySelector(".middle-text");
    const b = button.getBoundingClientRect(), l = label.getBoundingClientRect();
    const extra = getComputedStyle(button, "::before");
    const hit = b.height - parseFloat(extra.top) - parseFloat(extra.bottom);
    return b.height === 32 && hit >= 44 && row.offsetHeight <= 32 && l.height <= 24 && l.right <= b.left &&
      Math.abs(l.top + l.height/2 - b.top - b.height/2) < 1 && row.scrollWidth <= row.clientWidth ? [] : [row.innerText];
  })), []);
  await shots("language");
  const canvas = page.locator(".canvas-content");
  const toggle = page.locator(".proof-tools summary");
  const below = page.locator(phone ? ".phone-tabs" : ".canvas-actionbar");
  const before = await canvas.boundingBox(), rest = await below.boundingBox();
  await press(toggle);
  const panel = page.locator(".simulation-controls");
  await panel.waitFor();
  const area = await panel.boundingBox(), moved = await below.boundingBox();
  assert.deepEqual(await canvas.boundingBox(), before);
  if (phone) {
    assert.ok(Math.abs(area.y - before.y - before.height) < 1);
    assert.ok(moved.y >= area.y + area.height - 1 && moved.y > rest.y);
  } else {
    assert.ok(Math.abs(area.y - before.y) < 1);
    assert.deepEqual(moved, rest);
  }
  if (phone) assert.ok((await page.locator(".prop").boundingBox()).y >= moved.y + moved.height - 1);
  await shots("proof");
  await press(toggle);
  await panel.waitFor({state:"hidden"});
  assert.deepEqual(await canvas.boundingBox(), before);
  assert.deepEqual(await below.boundingBox(), rest);
  await page.close();
}
try {
  await check(true);
  await check(false);
} finally {
  await browser.close();
  await server.close();
}
