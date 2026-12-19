import { checkIconCells } from "./helpers/icon-cell.mjs";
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


async function transitions(page) {
  await page.locator(".package-shell [data-ui-control^=tzgq_page_]").first().waitFor({state:"attached"});
  const result = await page.evaluate(async () => {
    const shell = document.querySelector(".package-shell");
    const initial = shell.getBoundingClientRect();
    const current = () => shell.querySelector("[data-ui-control^=tzgq_page_]")?.dataset.uiControl;
    const next = () => new Promise(requestAnimationFrame);
    const sizes = new Set();
    for (const name of ["expedition","briefing","layout_demo","route","expedition","route"]) {
      const old = current();
      document.querySelector('.tree-entry[aria-label="' + name + '"]').click();
      for (let frame = 0; ; frame++) {
        await next();
        const box = shell.getBoundingClientRect();
        sizes.add([box.width, box.height].join("x"));
        if (!shell.isConnected || !box.width || !box.height || shell.querySelector(".canvas-empty") ||
          ["x","y","width","height"].some(k => Math.abs(initial[k]-box[k]) > 1))
          throw Error(name + " frame " + frame + " " + [...sizes]);
        if (frame >= 3 && current() && current() !== old && !shell.closest("[inert]")) break;
        if (frame > 300) throw Error("Page did not change: " + name);
      }
    }
    return [...sizes];
  });
  assert.equal(result.length, 1, result.join(", "));
}

async function check(phone) {
  const page = await browser.newPage({locale:"zh-CN", isMobile:phone, hasTouch:phone,
    viewport:phone ? {width:390,height:844} : {width:1440,height:900}});
  page.setDefaultTimeout(12000);
  await skipStartupDialogs(page);
  await page.route("**/editor-art/index.json", route => route.fulfill({json:{blocks:[], items:[]}}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const press = el => phone ? el.tap() : el.click();
  const node = page.locator('[data-quest="supplies"] svg').first();
  await node.waitFor();
  if (!phone) {
    await transitions(page);
    await page.locator('[data-tour="player-toggle"]').click();
    await page.locator('[data-tour="player"]').waitFor();
    await transitions(page);
    await page.locator(".canvas-tools .segments button").first().click();
    await node.waitFor();
    assert.ok(await page.locator(".simulated-screen").evaluate(el => {
      const css = getComputedStyle(el), line = getComputedStyle(el.parentElement,"::after");
      return css.backgroundColor === "rgba(0, 0, 0, 0)" && css.backgroundImage === "none" &&
        line.borderStyle === "dashed" && line.borderWidth === "1px";
    }));
    const proof = page.locator(".proof-tools summary");
    await proof.click();
    await page.locator(".reference-picker input").setInputFiles("public/skin/ui/detail_plus.png");
    await page.waitForFunction(() => document.querySelector(".simulated-screen").style.backgroundImage.includes("blob:"));
    await page.getByRole("button",{name:"清除底图"}).click();
    await page.waitForFunction(() => !document.querySelector(".simulated-screen").style.backgroundImage);
    await proof.click();
    await page.locator(".simulation-controls").waitFor({state:"detached"});
  }
  const tree = page.locator(".editor-tree");
  await press(tree.locator(".tree-tools").getByText("+ 新分组"));
  const field = tree.locator(".tree-rename");
  await field.fill("旅途");
  await field.press("Enter");
  const group = tree.locator(".tree-group").first();
  const branch = tree.locator(".tree-group-block").first();
  await branch.locator(".tree-children").first().waitFor();
  assert.ok(await branch.evaluate(el => [...el.querySelectorAll(".tree-children")].every(list => {
    const line = getComputedStyle(list.lastElementChild,"::before");
    return list.getBoundingClientRect().x - list.previousElementSibling.getBoundingClientRect().x === 16 &&
      line.borderLeftWidth === "1px" && line.borderLeftStyle === "solid";
  })));
  await press(group);
  assert.equal(await branch.locator(".tree-children").count(),0);
  await press(group);
  await press(node);
  const bar = page.locator(".entry-toolbar");
  await bar.waitFor();
  assert.deepEqual(await bar.locator("small").allTextContents(),["0/4","8"]);
  assert.ok(await bar.locator("button").evaluateAll((buttons, phone) => buttons.every(button => {
    const css = getComputedStyle(button), b = button.getBoundingClientRect();
    const hit = getComputedStyle(button,"::before");
    const r = button.querySelector("small")?.getBoundingClientRect();
    return css.borderWidth === "0px" && css.backgroundColor === "rgba(0, 0, 0, 0)" &&
      (!phone || (b.width-2*parseFloat(hit.left)>=44 && b.height-2*parseFloat(hit.top)>=44)) &&
      (!r || (r.right<=b.right && r.left>=b.left && r.bottom<=b.bottom && r.top>=b.top));
  }),phone));
  for (const colorScheme of phone ? ["light"] : ["light","dark"]) {
    await page.emulateMedia({colorScheme});
    await page.waitForFunction(theme => document.documentElement.dataset.theme === theme,colorScheme);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0,0);
    await page.screenshot({path:dir+"/third-"+(phone?"phone":"desktop")+"-"+colorScheme+".png", animations:"disabled"});
  }
  await press(bar.locator("button").first());
  await page.locator('[data-entry-key="conditions/planks"]').waitFor();
  await page.close();
}
try { await check(false); await check(true); }
finally { await browser.close(); await server.close(); }
