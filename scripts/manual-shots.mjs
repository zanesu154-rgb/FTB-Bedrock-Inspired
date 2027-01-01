// Takes the pictures of the manual from the real editor (docs/spec/user-manual.md).
// Build the site first and put its item pictures into dist/editor-art, then run: node scripts/manual-shots.mjs
// CHROMIUM_PATH chooses the browser. Needs Python with Pillow to make the files small.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "../tests/browser/helpers/startup.mjs";

if (!existsSync("dist/editor-art/index.json")) throw Error("dist/editor-art is missing: the pictures would show no items");
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const names = JSON.parse(readFileSync("scripts/manual-shots.json", "utf8"));
const files = [];

async function run(locale, phone) {
  const words = JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`, "utf8")), t = key => words[key], own = names[locale];
  const context = await browser.newContext({ locale: locale.replace("_", "-"), colorScheme: "light", ...phone
    ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
    : { viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1.5 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const press = target => phone ? target.tap() : target.click();
  const shot = async (name, options) => {
    await page.waitForTimeout(500);
    const path = `docs/manual/images/${locale}/${name}.png`;
    await (options?.of ?? page).screenshot({ path, ...(options?.clip ? { clip: options.clip } : {}) });
    files.push(path);
  };
  await page.locator('[data-quest="ready"] svg').first().waitFor();
  await press(page.locator('[data-tour="file-toggle"]').first());
  await press(page.locator('[data-tour="new-project"]'));
  await page.locator('[data-tour="create-name"]').fill(own.book);
  if (!phone) await shot("new-project", { of: page.locator(".modal-panel") });
  await press(page.locator('[data-tour="create-submit"]'));
  await page.getByText("page_1").first().waitFor();
  await page.waitForTimeout(1200);

  const stage = await page.locator(".quest-map-stage").boundingBox();
  const at = x => [stage.x + stage.width * x, stage.y + stage.height * .5];
  const quest = async (x, item, count, title, name) => {
    await page.mouse.click(...at(x), { button: "right" });
    await press(page.getByRole("menuitem", { name: t("ui.newQuest"), exact: true }));
    const collect = page.getByRole("menuitem", { name: t("ui.collect") }).first();
    await collect.waitFor();
    if (name) await shot(name);
    await press(collect);
    await page.locator('[data-tour="resource-search"]').fill(item);
    await press(page.locator(`[data-tour="pick-${item}"]`));
    await page.locator('[data-tour="amount"]').fill(count);
    if (name && !phone) await shot("collect", { of: page.locator(".modal-panel") });
    await press(page.locator('[data-tour="resource-confirm"]'));
    await page.locator(".modal-panel").waitFor({ state: "hidden" });
    const field = page.getByLabel(t("ui.title"), { exact: true }).first();
    await field.fill(title);
    await field.press("Tab");
  };
  await quest(.3, "minecraft:oak_log", "4", own.first, "new-quest" + (phone ? "-phone" : ""));
  await quest(.55, "minecraft:crafting_table", "1", own.second);
  const node = i => page.locator("[data-quest]").nth(i).locator("svg").first();
  if (phone) {
    await press(node(0));
    await shot("phone-toolbar");
    await press(page.locator("[data-tour=phone-connect]").first());
    await press(node(1));
    await page.waitForTimeout(400);
    await press(page.getByText(t("ui.phoneOverview"), { exact: true }));
    await shot("phone-overview");
  } else {
    await node(0).click({ button: "right" });
    await page.getByRole("menuitem", { name: t("ui.clickToConnectTasks") }).click();
    await node(1).click();
    await node(0).click();
    await page.locator(".entry-toolbar").getByRole("button", { name: t("ui.addReward") }).click();
    await page.getByRole("menuitem", { name: t("ui.item"), exact: true }).click();
    await page.locator('[data-tour="resource-search"]').fill("minecraft:apple");
    await page.locator('[data-tour="pick-minecraft:apple"]').click();
    await page.locator('[data-tour="amount"]').fill("4");
    await page.locator('[data-tour="resource-confirm"]').click();
    await page.locator(".modal-panel").waitFor({ state: "hidden" });
    await page.mouse.move(700, 740);
    await shot("linked");
    await page.getByRole("button", { name: t("ui.playerView"), exact: true }).first().click();
    await page.waitForTimeout(800);
    await page.locator(".package-shell [data-action='1'], .package-node").first().click();
    await shot("player");
    await page.locator("[data-tour=open-export]").first().click();
    await page.waitForTimeout(1500);
    await shot("export", { of: page.locator(".modal-panel") });
  }
  await context.close();
}

try {
  for (const locale of ["zh_CN", "en_US"]) for (const phone of [false, true]) await run(locale, phone);
  const small = spawnSync("python3", ["-c", "import sys\nfrom PIL import Image\nfor f in sys.argv[1:]:\n  Image.open(f).convert('RGB').quantize(128, dither=0).save(f, optimize=True)", ...files], { stdio: "inherit" });
  if (small.status) throw Error("The pictures could not be made smaller");
  console.log(files.length + " pictures");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
