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


function luminance(color) {
  assert.match(color, /^rgb[(]/); // Both the text and its backing surface must be opaque.
  const [r, g, b] = color.match(/[0-9]+/g).map(value => {
    const v = Number(value) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function check(phone) {
  const page = await browser.newPage({locale:"zh-CN", isMobile:phone, hasTouch:phone,
    viewport:phone ? {width:390,height:844} : {width:1440,height:900}});
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const supplies = page.locator('[data-quest="supplies"] svg').first();
  if (phone) await supplies.tap();
  else await supplies.click();
  const toolbar = page.locator(".entry-toolbar");
  await toolbar.waitFor();
  for (const colorScheme of ["light","dark"]) {
    await page.emulateMedia({colorScheme});
    await page.waitForFunction(theme => document.documentElement.dataset.theme === theme,colorScheme);
    await page.evaluate(() => document.fonts.ready);
    const badges = await toolbar.locator(".entry-toolbar-icons small").evaluateAll(nodes => nodes.map(node => ({
      color: getComputedStyle(node).color,
      background: getComputedStyle(node.closest(".entry-toolbar")).backgroundColor,
    })));
    assert.equal(badges.length, 2);
    for (const {color, background} of badges) {
      const [a,b] = [color, background].map(luminance);
      const ratio = (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
      console.log(colorScheme, color, background, ratio.toFixed(2));
      assert.ok(ratio >= 4.5, JSON.stringify({colorScheme, color, background, ratio}));
    }
    const rows = await toolbar.locator(".entry-toolbar-row").evaluateAll(rows => rows.map(row => {
      const rect = selector => row.querySelector(selector).getBoundingClientRect();
      const label = rect("span"), art = rect(".resource-art"), plus = rect(".entry-toolbar-add img");
      const center = box => box.y + box.height / 2;
      const badge = rect("small");
      return { x:art.x, height:row.offsetHeight, aligned:Math.abs(center(label)-center(art))<=2 &&
        Math.abs(center(art)-center(plus))<=2, sizes:[art.width, art.height, plus.width, plus.height],
        overlaps:badge.top < art.bottom && badge.left < art.right && badge.bottom >= art.bottom };
    }));
    assert.equal(rows.length,2);
    assert.equal(rows[0].x,rows[1].x);
    for (const row of rows) {
      assert.ok(row.aligned && row.height <= 40 && row.overlaps,JSON.stringify(row));
      assert.deepEqual(row.sizes,[24,24,24,24]);
    }
    await toolbar.screenshot({path:dir+"/v151-"+(phone?"phone":"desktop")+"-"+colorScheme+".png"});
  }
  const frame = page.locator(".quest-overview");
  assert.equal(await toolbar.locator("small").first().evaluate(el => getComputedStyle(el).fontSize), "14px");
  const before = await frame.boundingBox();
  const top = (await toolbar.boundingBox()).y;
  await page.locator(".quest-sections").evaluate(el => el.scrollTop = 155);
  assert.deepEqual(await frame.boundingBox(),before);
  assert.equal((await toolbar.boundingBox()).y < top,phone);
  assert.ok(await frame.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    return css.borderBottomWidth === "1px" && css.backgroundColor.startsWith("rgb(") &&
      [0.15,0.5,0.9].every(x => [0.1,0.5,0.95].every(y =>
        el.contains(document.elementFromPoint(rect.x + rect.width*x, rect.y + rect.height*y))));
  }));
  if (phone) {
    assert.ok(Math.abs(before.height-53)<=1);
    assert.equal((await frame.locator("img").boundingBox()).width,32);
    await page.locator('[data-tour="player-toggle"]').tap();
    const reset = page.getByRole("button",{name:"重置模拟"});
    const box = await reset.boundingBox();
    assert.ok(box && box.x+box.width <= 390 && box.y >= 0);
    await reset.tap();
    return page.close();
  }
  const site = async code => {
    await page.locator(".site-language:visible").click();
    await page.locator('.language-menu button[lang="'+code+'"]').click();
  };
  const preview = page.locator(".locale-picker");
  for (const chapter of [false,true]) {
    if (chapter) {
      await page.locator(".tree-entry").filter({has:page.locator(".tree-icon")}).first().click();
      await page.locator(".prop").getByLabel("未解锁时的进度",{exact:true}).selectOption("complete");
      await supplies.click();
    }
    await preview.selectOption("en_US");
    await page.getByText(chapter ? "当前为直接完成，来自章节" : "当前为直接完成（默认）").waitFor();
    assert.match(await toolbar.locator("button").first().getAttribute("aria-label"), /^提交/);
    await site("en-US");
    await preview.selectOption("zh_CN");
    await page.getByText(chapter ? "Currently Complete immediately, from the chapter" : "Currently Complete immediately (default)").waitFor();
    assert.match(await toolbar.locator("button").first().getAttribute("aria-label"), /^Submit/);
    await site("zh-CN");
  }
  await page.locator(".prop-tabs").getByText("外观").click();
  await page.getByRole("combobox",{name:"皮肤",exact:true}).selectOption("btb");
  for (const player of [false,true]) {
    if (player) await page.locator('[data-tour="player-toggle"]').click();
    await page.locator('[data-ui-control="btb_drawer_toggle"]').waitFor();
    await page.locator('.package-shell [data-ui-control^="tzgq_page_"]').first().waitFor({state:"attached"});
    const stage = page.locator(".simulated-screen");
    assert.equal(await stage.locator('[data-ui-control="btb_fullscreen"]').count(),0);
    assert.ok(await stage.evaluate(el => {
      const clear = node => getComputedStyle(node).backgroundColor === "rgba(0, 0, 0, 0)" &&
        getComputedStyle(node).backgroundImage === "none";
      const border = getComputedStyle(el.parentElement,"::after");
      return clear(el) && clear(el.parentElement) && clear(el.querySelector(".package-shell")) &&
        border.borderStyle === "dashed" && border.borderWidth === "1px";
    }));
  }
  await page.close();
}
try { await check(false); await check(true); }
finally { await browser.close(); await server.close(); }
