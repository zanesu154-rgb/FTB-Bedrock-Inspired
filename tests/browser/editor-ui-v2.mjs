import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const dir = "tests/browser/screenshots";
await mkdir(dir, { recursive: true });

async function setup(phone) {
  const page = await browser.newPage({ locale: "zh-CN", colorScheme: "light",
    viewport: phone ? { width: 412, height: 915 } : { width: 1440, height: 940 },
    isMobile: phone, hasTouch: phone });
  await skipStartupDialogs(page);
  await page.addInitScript(() => localStorage.setItem("tzgq.hideWheelHint", "true"));
  await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
  await page.goto(url);
  const ready = page.locator('[data-quest="ready"] svg').first();
  await ready.waitFor();
  if (phone) {
    await ready.tap();
    await page.locator(".canvas-actionbar button:enabled:first-child").waitFor();
  } else await ready.click();
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(mode => document.documentElement.dataset.theme === mode, colorScheme);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    const ratios = await page.evaluate(() => {
      const ctx = document.createElement("canvas").getContext("2d");
      function luminance(...colors) {
        ctx.clearRect(0, 0, 1, 1);
        for (const color of colors) {
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
        }
        return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).reduce((sum, channel, i) => {
          const v = channel / 255;
          return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        }, 0);
      }
      const bar = document.querySelector(".topbar");
      function ratio(button) {
        const css = getComputedStyle(button);
        const bg = luminance(getComputedStyle(bar).backgroundColor, css.backgroundColor);
        const fg = luminance(css.color);
        return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
      }
      const result = { export: ratio(bar.querySelector(".primary")) };
      for (const severity of ["warning", "error"]) {
        const badge = document.createElement("button");
        badge.className = "issue-dot";
        Object.assign(badge.dataset, { issues: "true", severity });
        bar.append(badge);
        result[severity] = ratio(badge);
        badge.remove();
      }
      return result;
    });
    for (const [name, value] of Object.entries(ratios)) assert.ok(value >= 4.5, name + " " + colorScheme + " " + value);
    await page.evaluate(() => Promise.all(Array.from(document.querySelectorAll(".canvas-col img"), img => img.decode().catch(() => {}))));
    await page.screenshot({ path: `${dir}/editor-${phone ? "phone" : "desktop"}-${colorScheme}.png` });
  }
  return page;
}

async function gameFamily(locator) {
  const [token, actual, expected] = await locator.first().evaluate(el => {
    const css = getComputedStyle(el);
    const token = css.getPropertyValue("--game-font").trim();
    const probe = document.createElement("div");
    probe.style.fontFamily = token;
    document.body.append(probe);
    const family = getComputedStyle(probe).fontFamily;
    probe.remove();
    return [token, css.fontFamily, family];
  });
  assert.match(token, /Unifont/);
  assert.equal(actual, expected);
  return actual;
}

try {
  const page = await setup(false);
  const families = [];
  for (const mode of ["standard", "pixel"]) {
    await page.locator(".view-menu summary").click();
    const font = page.getByRole("combobox", { name: "界面字体" });
    if (mode === "standard") assert.equal(await font.inputValue(), "standard");
    else await font.selectOption(mode);
    assert.match(await page.locator("body").evaluate(el => getComputedStyle(el).fontFamily),
      mode === "standard" ? /^Inter/ : /^"mac's Minecraft"/);
    await page.locator(".view-menu summary").click();
    const scene = await gameFamily(page.locator(".package-shell.json-ui-scene"));
    await page.keyboard.down("Control");
    await page.keyboard.down("Shift");
    const label = await gameFamily(page.locator(".canvas-id-label"));
    await page.keyboard.up("Shift");
    await page.keyboard.up("Control");
    await page.locator('[data-quest="ready"] svg').first().dblclick();
    await page.locator(".detail-editor").waitFor();
    const detail = await gameFamily(page.locator('.package-shell [data-ui-control="body"] .json-ui-label-text'));
    await page.getByRole("button", { name: "编辑说明", exact: true }).click();
    const inline = await gameFamily(page.locator(".detail-inline-description"));
    families.push({ scene, label, detail, inline });
    await page.reload();
    await page.locator('[data-quest="ready"] svg').first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.font), mode);
  }
  assert.deepEqual(families[0], families[1]);
  await page.close();

  const phone = await setup(true);
  const status = phone.locator(".phone-graph [data-status-bar]");
  const reset = await phone.locator(".graph-zoom-reset").boundingBox();
  for (const part of await status.locator("span").all()) {
    const box = await part.boundingBox();
    assert.ok(box.height <= 20 && box.x + box.width <= reset.x, JSON.stringify(box));
  }
  assert.equal(await status.locator("span").count(), 4);
  await phone.locator(".phone-tabs button:first-child").tap();
  const name = phone.locator('[data-tour="project-name"]');
  const text = name.locator(".middle-text");
  for (const title of ["远征准备任务指南与补给清单", "Stronghold Explorer & End Portal", "冒険の準備と出発の手引き", "Путешествие в крепость"]) {
    await name.dblclick();
    const input = phone.locator('[data-tour="name-input"]');
    await input.fill(title);
    await input.press("Enter");
    await text.evaluate(el => el.style.width = "90px");
    await phone.waitForFunction(() => document.querySelector('[data-tour="project-name"] span')?.textContent.includes("…"));
    const short = await text.textContent();
    assert.ok(short.startsWith(title[0]) && short.endsWith(title.at(-1)), short);
    assert.equal(await text.getAttribute("aria-label"), title);
    assert.equal(await text.getAttribute("title"), title);
    await text.evaluate(el => el.style.width = "300px");
    await phone.waitForFunction(expected => document.querySelector('[data-tour="project-name"] span')?.textContent === expected, title);
  }
  const rect = await text.boundingBox();
  const session = await phone.context().newCDPSession(phone);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: rect.x + 5, y: rect.y + 5 }] });
  const tip = phone.locator(".middle-tip");
  await tip.waitFor({ timeout: 2500 });
  assert.equal(await tip.textContent(), await text.getAttribute("title"));
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
