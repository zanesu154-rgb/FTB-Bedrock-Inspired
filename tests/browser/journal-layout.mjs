import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1600, height: 980 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(15000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const button = name => page.getByRole("button", { name, exact: true });
  const geometry = () => page.locator(".graph-embedded [data-quest], .graph-embedded [data-edge]").evaluateAll(nodes =>
    nodes.map(el => [el.dataset.quest ?? el.dataset.edge, el.getAttribute("transform") ?? el.getAttribute("points")]));
  await page.locator('.graph-embedded [data-quest="ready"]').waitFor();
  const before = await geometry();
  assert.ok(before.length > 3);
  await button("外观").click();
  const skin = page.getByRole("combobox", { name: "皮肤", exact: true });
  const original = await skin.inputValue();
  await skin.selectOption("journal");
  // This test exercises "Check now", which the flowchart entry replaces when enabled.
  await page.getByRole("switch", { name: "在任务详情中显示「流程图」按钮" }).uncheck();
  await button("玩家视角").click();
  const book = page.locator(".package-viewport:not([inert]) .journal-book");
  const entry = id => book.locator(`[data-journal-quest="${id}"]`);
  const filter = id => book.locator(`[data-journal-filter="${id}"]`);
  const detail = id => book.locator(`[data-journal-detail="${id}"]`);
  const capture = async name => {
    await detail("ready").waitFor();
    await page.evaluate(() => document.fonts.ready);
    // A viewport change reaches the book one resize observation later.
    let box, port;
    for (let i = 0; i < 40; i++) {
      box = await book.boundingBox();
      port = await page.locator(".package-viewport").boundingBox();
      if (box.y >= port.y - 1 && box.y + box.height <= port.y + port.height + 1) break;
      await page.waitForTimeout(50);
    }
    assert.ok(box.width > 200 && box.height > 100 && box.y >= port.y - 1 && box.y + box.height <= port.y + port.height + 1);
    const measurements = await book.evaluate(root => {
      const rect = selector => root.querySelector(selector).getBoundingClientRect();
      const paper = rect(".journal-paper");
      const clip = rect(".journal-clip");
      const unit = clip.width / 58;
      const rows = [...root.querySelectorAll("[data-journal-quest]")].map(row => ({
        height: row.getBoundingClientRect().height / unit,
        lines: Number(row.dataset.lines),
        tree: row.querySelector(".journal-tree")?.getAttribute("src") ?? "",
      }));
      return { dx: (clip.left + clip.width / 2 - paper.left - paper.width / 2) / unit,
        bite: (clip.bottom - paper.top) / unit, rows };
    });
    assert.ok(Math.abs(measurements.dx) < 0.05, JSON.stringify(measurements));
    assert.ok(Math.abs(measurements.bite - 2) < 0.05, JSON.stringify(measurements));
    assert.ok(measurements.rows.every(row => Math.abs(row.height - (11 + (row.lines - 1) * 10)) < 0.05 && row.tree), JSON.stringify(measurements));
    if (process.argv[2]) {
      await mkdir(process.argv[2], { recursive: true });
      await page.locator(".package-viewport").screenshot({ path: process.argv[2] + "/" + name + ".png" });
    }
  };
  const checkFilters = async (name, labels) => {
    const strip = book.locator(".journal-filters");
    assert.deepEqual(await strip.locator("span").allTextContents(), labels);
    for (const id of ["complete", "active", "all"]) {
      await filter(id).click();
      await filter(id).hover();
      const valid = await strip.evaluate(el => {
        const selected = el.querySelector('[aria-pressed="true"]');
        const span = selected.querySelector("span");
        const ringEl = selected.querySelector(".journal-filter-ring");
        const style = getComputedStyle(ringEl);
        const button = getComputedStyle(selected);
        const ring = ringEl.getBoundingClientRect();
        const unit = ring.height / 18;
        const clear = [...el.querySelectorAll("span")].every(other => {
          if (other === span) return true;
          const range = document.createRange();
          range.selectNodeContents(other);
          const text = range.getBoundingClientRect();
          return getComputedStyle(other).borderImageSource === "none" &&
            (text.right < ring.left || text.left > ring.right);
        });
        const cell = selected.getBoundingClientRect();
        const center = ring.top + ring.height / 2;
        return Math.abs(center - (cell.top + cell.height / 2)) < unit * 0.05 &&
          clear && ring.height / unit > 17.5 && ring.height / unit < 18.5 &&
          span.offsetHeight === 10 && Math.abs(ring.width / unit - 37) < 0.6 &&
          style.borderImageSource !== "none" && button.outlineStyle === "none" &&
          button.backgroundColor === "rgba(0, 0, 0, 0)";
      });
      assert.ok(valid, name + " " + id);
    }
  };
  await capture("desktop");
  await page.evaluate(() => document.fonts.ready);
  const textWidth = async (selector, text) => {
    const clip = await book.locator(selector).filter({ hasText: text }).first().evaluate((el, expected) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node && !node.textContent.includes(expected)) node = walker.nextNode();
      const range = document.createRange();
      range.selectNodeContents(node ?? el);
      const box = range.getBoundingClientRect();
      const unit = el.closest(".journal-book").getBoundingClientRect().width / 320;
      return { x: box.x - 2, y: box.y - 2, width: box.width + 4, height: box.height + 4, unit };
    }, text);
    const image = await page.screenshot({ clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height } });
    const span = await page.evaluate(async source => {
      const picture = new Image();
      picture.src = source;
      await picture.decode();
      const canvas = document.createElement("canvas");
      canvas.width = picture.width;
      canvas.height = picture.height;
      const context = canvas.getContext("2d");
      context.drawImage(picture, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = canvas.width, right = -1;
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4;
        if (pixels[i] < 150 && pixels[i + 1] < 130) { left = Math.min(left, x); right = Math.max(right, x); }
      }
      return right < left ? 0 : right - left + 1;
    }, "data:image/png;base64," + image.toString("base64"));
    const unit = (await book.boundingBox()).width / 320;
    const ratio = await page.evaluate(() => devicePixelRatio);
    return span / ratio / unit;
  };
  const near = (actual, expected) => Math.abs(actual - expected) <= expected * 0.03;
  const readyWidth = await textWidth('[data-journal-quest="ready"] .journal-name', "准备出发");
  assert.ok(near(readyWidth, 36), "准备出发 " + readyWidth);
  await checkFilters("zh", ["全部", "已完成", "进行中"]);
  const language = page.getByRole("combobox", { name: "预览语言" });
  await language.selectOption("en_US");
  await filter("active").getByText("Active", { exact: true }).waitFor();
  const nightWidth = await textWidth('[data-journal-quest="hunter"] .journal-name', "Night Watch");
  const tasksWidth = await textWidth(".journal-count", "Tasks");
  assert.ok(near(nightWidth, 55), "Night Watch " + nightWidth);
  assert.ok(near(tasksWidth, 28), "Tasks " + tasksWidth);
  await checkFilters("en", ["All", "Done", "Active"]);
  const clipped = await book.evaluate(root => [...root.querySelectorAll("*")].flatMap(el => {
    const style = getComputedStyle(el);
    if (style.overflowY === "auto" || style.overflowY === "scroll") return [];
    const text = [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (!text || el.clientHeight === 0) return [];
    const line = parseFloat(style.lineHeight) || 10;
    if (style.webkitLineClamp && style.webkitLineClamp !== "none") {
      return el.clientHeight + 0.5 < line ? [el.className + " short " + el.clientHeight] : [];
    }
    return el.scrollHeight > el.clientHeight ? [el.className + " " + el.textContent.trim() + " " + el.scrollHeight + ">" + el.clientHeight] : [];
  }));
  assert.deepEqual(clipped, []);
  await language.selectOption("zh_CN");
  await filter("active").getByText("进行中", { exact: true }).waitFor();
  await entry("hunter").click();
  await detail("hunter").waitFor();
  const track = book.locator(".journal-progress i").first();
  assert.deepEqual(await track.evaluate(el => [el.offsetWidth, el.offsetHeight]), [60, 3]);
  if (process.argv[2]) {
    // Layout fixture using the real progress row and loaded journal textures.
    await track.evaluate(el => {
      const fixture = document.createElement("div");
      fixture.id = "progress-comparison";
      fixture.style.cssText = "position:absolute;left:50px;top:50px;background:var(--paper);padding:10px;box-shadow:0 0 0 3px var(--paper);z-index:50";
      for (const n of [0, 4, 8]) {
        const row = el.parentElement.cloneNode(true);
        row.style.height = "14px";
        row.dataset.done = String(n === 8);
        const bar = row.querySelector("i");
        bar.style.setProperty("--fill", 60 * n / 8 + "px");
        row.replaceChildren(n + "/8", bar);
        fixture.append(row);
      }
      el.closest(".journal-book").append(fixture);
    });
    const comparison = book.locator("#progress-comparison");
    await comparison.screenshot({ path: process.argv[2] + "/progress.png" });
    await comparison.evaluate(el => el.remove());
  }
  const fold = book.locator('[data-journal-fold="start"]');
  await fold.click();
  assert.equal(await entry("hunter").count(), 0);
  await fold.click();
  await filter("active").click();
  assert.equal(await filter("active").getAttribute("aria-pressed"), "true");
  await filter("all").click();
  const ribbon = book.locator('[data-journal-ribbon="start"]');
  await ribbon.click();
  assert.equal(await ribbon.getAttribute("aria-pressed"), "true");
  await ribbon.click();
  await entry("ready").click();
  await button("编辑").click();
  await button("外观").click();
  await skin.selectOption(original);
  await page.locator("label").filter({ hasText: "目标设备" }).locator("select").selectOption("phone");
  await skin.selectOption("journal");
  await button("玩家视角").click();
  await book.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("phone");
  await checkFilters("phone", ["全部", "已完成", "进行中"]);
  await book.locator(".journal-pin").click();
  await book.locator('[data-journal-fold="@pins"]').waitFor();
  await book.locator(".journal-pin").click();
  await book.locator(".journal-inspect").click();
  await filter("active").click();
  assert.equal(await entry("ready").count(), 0);
  await filter("complete").click();
  await entry("ready").click(); // Claimable counts as done.
  await book.locator(".journal-claim").click();
  await book.locator("[data-journal-confirm]").click();
  await entry("ready").waitFor();
  await book.locator('.journal-rewards [data-done="true"]').first().waitFor();
  assert.equal(await book.locator(".journal-progress").first().innerText(), "已完成");
  await capture("completed");
  await book.locator(".journal-close").click();
  await book.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1600, height: 980 });
  await button("编辑").click();
  await button("外观").click();
  await skin.selectOption(original);
  await page.locator('.graph-embedded [data-quest="ready"]').waitFor();
  assert.deepEqual(await geometry(), before);
} finally {
  await browser.close();
  await server.close();
}
