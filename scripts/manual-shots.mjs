// Takes the pictures of the manual from the real editor (docs/spec/user-manual.md).
// Build the site first and put its item pictures into dist/editor-art, then run: node scripts/manual-shots.mjs
// CHROMIUM_PATH chooses the browser. Needs Python with Pillow to make the files small.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { importUtilityCraft } from "../tests/browser/helpers/utilitycraft.mjs";
import { skipStartupDialogs } from "../tests/browser/helpers/startup.mjs";
import { dynamicProperties, table, world } from "../tests/world-fixture.mjs";

if (!existsSync("dist/editor-art/index.json")) throw Error("dist/editor-art is missing: the pictures would show no items");
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
const names = JSON.parse(readFileSync("scripts/manual-shots.json", "utf8"));
const files = [];

/** What a picture of one section needs: its summary opened and everything else closed. */
async function section(page, label) {
  const part = page.locator(".inspector-quest details").filter({ has: page.locator("summary", { hasText: label }) }).first();
  await page.locator(".inspector-quest").evaluate(panel => panel.querySelectorAll(":scope details[open]").forEach(row => { row.open = false; }));
  await part.evaluate(row => { row.open = true; });
  await part.scrollIntoViewIfNeeded();
  return part;
}

/** Pictures of the sample project: a page with many quests, prerequisites and the details of entries. */
async function sample(page, t, shot) {
  await page.getByText("layout_demo").first().click();
  await page.waitForTimeout(800);
  await shot("map");
  await page.getByText("route", { exact: true }).first().click();
  const node = page.locator('[data-quest="ready"] svg').first();
  await node.click({ button: "right" });
  await shot("quest-menu", { of: page.getByRole("menu").first() });
  await page.keyboard.press("Escape");
  await page.locator("[data-quest]").nth(1).locator("svg").first().click();
  await shot("dependencies", { of: await section(page, t("ui.dependencies")) });

  const add = async (kind, name) => {
    await page.locator(".entry-toolbar").getByRole("button", { name: t(kind) }).click();
    await page.getByRole("menuitem", { name: t(name) }).first().click();
  };
  await add("ui.addCondition", "ui.defeat");
  await page.locator('[data-tour="resource-search"]').fill("minecraft:zombie");
  await page.locator('[data-tour="pick-minecraft:zombie"]').click();
  await page.locator('[data-tour="amount"]').fill("5");
  await page.locator('[data-tour="resource-confirm"]').click();
  await page.locator(".modal-panel").waitFor({ state: "hidden" });
  const card = page.locator('[data-entry-key^="conditions/"]').last();
  await page.waitForTimeout(400);
  await card.locator("details", { hasText: t("ui.whereAndWhen") }).first().evaluate(row => { row.open = true; });
  await card.locator(".segments button", { hasText: t("ui.night") }).click();
  // The panel scrolls, so a long card needs a tall window.
  const tall = async (name, of) => {
    await page.setViewportSize({ width: 1280, height: 2400 });
    await shot(name, { of });
    await page.setViewportSize({ width: 1280, height: 760 });
  };
  await tall("condition", card);
  await add("ui.addReward", "ui.randomReward");
  await page.waitForTimeout(400);
  const confirm = page.locator('.modal-panel .primary');
  if (await confirm.count()) await confirm.click();
  await tall("random", page.locator('[data-entry-key^="rewards/"]').last());

  await page.locator(".inspector-quest [data-recipe-new]").evaluate(button => button.click());
  const dialog = page.locator("[data-recipe-dialog]");
  const put = async (place, id, count) => {
    await dialog.locator(`[data-recipe-slot="${place}"]`).click();
    await page.locator('[data-tour="resource-search"]').fill("minecraft:" + id);
    await page.locator(`[data-tour="pick-minecraft:${id}"]`).click();
    if (count) await page.locator('[data-tour="amount"]').fill(count);
    await page.locator('[data-tour="resource-confirm"]').click();
  };
  await put(1, "coal");
  // One pick would go on filling slots.
  await dialog.getByRole("button", { name: t("ui.recipe.stop"), exact: true }).click();
  await put(4, "stick");
  await put("output", "torch", "4");
  await shot("recipe", { of: page.locator(".modal-panel").last() });
  await page.locator(".modal-panel").last().locator(".primary").click();
  await dialog.waitFor({ state: "hidden" });
  await page.evaluate(() => window.dispatchEvent(new Event("tzgq:edit-detail")));
  await page.waitForTimeout(800);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(800);
  const book = await page.locator(".package-shell").first().boundingBox();
  await shot("details", { clip: { x: book.x + book.width * .2, y: book.y + book.height * .15, width: book.width * .6, height: book.height * .7 } });
  await page.setViewportSize({ width: 1280, height: 760 });
  await page.keyboard.press("Escape");
}

/** Skins, the backdrop, the toast, the book item and imported packs. Changes the sample project, so it has a page of its own. */
async function looks(page, t, shot) {
  // Wide enough for pictures of the whole book.
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.getByText("route", { exact: true }).first().click();
  await page.locator('[data-tour="tab-skin"]').click();
  await page.getByRole("button", { name: t("ui.playerView"), exact: true }).first().click();
  const book = async name => {
    await page.waitForTimeout(1200);
    await page.mouse.move(5, 750);
    await shot(name, { of: page.locator(".package-viewport:not([inert]) .package-shell").first() });
  };
  const skin = id => page.locator('[data-tour="skin"]').selectOption(id);
  await skin("journal");
  await book("skin-journal");
  await page.getByText("layout_demo").first().click();
  await page.locator('[data-tour="tab-skin"]').click();
  for (const [id, name] of [["btb", "minimal"], ["blueprint", "blueprint"], ["adrift", "default"]]) {
    await skin(id);
    await book("skin-" + name);
  }
  await page.locator("[data-backdrop]").getByRole("button", { name: t("ui.choose") }).click();
  await page.locator(".modal-panel input").first().fill("stonebrick");
  await page.locator('[data-block="stonebrick"]').click();
  await book("backdrop");

  await page.locator('[data-tour="file-toggle"]').first().click();
  await page.locator(".main-menu [data-book-item-open]").click();
  await shot("book-item", { of: page.locator(".modal-panel") });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 760 });

  await page.getByRole("button", { name: t("ui.edit"), exact: true }).first().click();
  await importUtilityCraft(page);
  if (!await page.locator(".pack-catalog-import").isVisible()) await page.locator('[data-tour="file-toggle"]').first().click();
  await page.waitForTimeout(600);
  await shot("import-packs", { of: page.locator(".pack-catalog-import").locator("xpath=..") });
  await page.keyboard.press("Escape");
  if (await page.locator(".pack-catalog-import").isVisible()) await page.locator('[data-tour="file-toggle"]').first().click();

  await page.locator(".prop-tabs button").first().click();
  await page.getByText("route", { exact: true }).first().click();
  await page.locator('[data-quest="ready"] svg').first().click();
  await page.locator(".entry-toolbar").getByRole("button", { name: t("ui.addCondition") }).click();
  await page.getByRole("menuitem", { name: t("ui.energy.title") }).first().click();
  const card = page.locator('[data-entry-key^="conditions/"]').last();
  await card.locator('[data-stored="liquid"]').click();
  await card.locator("[data-content-field]").click();
  await page.locator('[data-content="diesel"]').click();
  await page.setViewportSize({ width: 1280, height: 2000 });
  await shot("storage", { of: card });
  await page.setViewportSize({ width: 1280, height: 760 });
  const toast = await section(page, t("ui.toast.title"));
  await shot("toast", { of: toast });
}

/** Bounties, guides, languages, backups and changes made in the game. Leaves another project open, so it has a page of its own. */
async function more(page, t, shot, own) {
  const menu = () => page.locator('[data-tour="file-toggle"]').first().click();
  const dialog = page.locator("dialog[open]").last();
  await page.locator('[data-tour="bounty"]').first().click();
  await page.waitForTimeout(600);
  const enable = page.getByRole("button", { name: t("ui.enableBountyBoard") });
  if (await enable.count()) await enable.first().click();
  await page.locator("[data-board-list]").first().waitFor();
  for (const level of ["uncommon", "rare", "epic"]) {
    await page.locator(".board-add").click();
    await page.keyboard.press("Escape");
    await page.locator(".bounty-tree [data-bounty]").last().click();
    await page.keyboard.press("Escape");
    await page.locator(".prop-col").getByLabel(t("ui.rarity")).first().selectOption(level);
  }
  await page.waitForTimeout(1000);
  await shot("bounty-board");
  await page.getByText("route", { exact: true }).first().click();
  await page.locator(".prop-tabs button").nth(2).click();
  await shot("languages", { of: page.locator(".prop-col") });

  await page.locator("[data-tour=open-export]").first().click();
  await dialog.locator("[data-ingame-editing]").check();
  await page.waitForTimeout(1500);
  const option = text => dialog.locator("label.modal-check", { hasText: text }).boundingBox();
  await dialog.locator(".game-edit-steps").evaluate(row => { row.open = true; row.scrollIntoView({ block: "end" }); });
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.waitForTimeout(300);
  const box = await dialog.locator(".modal-panel").or(page.locator(".modal-panel")).first().boundingBox();
  const top = Math.min((await option(t("ui.embed.title"))).y, (await option(t("ui.game.option"))).y) - 6;
  const steps = await dialog.locator(".game-edit-steps").boundingBox();
  await shot("export-options", { clip: { x: box.x, y: top, width: box.width, height: Math.max(steps.y + steps.height, (await option(t("ui.embed.title"))).y + 90) - top + 14 } });
  await page.setViewportSize({ width: 1280, height: 760 });
  const confirm = dialog.getByRole("checkbox", { name: t("ui.confirmExportWithWarnings") });
  if (await confirm.count() && !await confirm.isChecked()) await confirm.check();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: t("ui.download"), exact: true }).click()]);
  const pack = unzipSync(new Uint8Array(readFileSync(await download.path())));
  await dialog.getByRole("button", { name: t("ui.cancel"), exact: true }).click();
  const text = name => strFromU8(pack["Quests_BP/" + name]);
  const prints = JSON.parse(/questPrints = (.*);/.exec(text("scripts/generated/edit.js"))[1]);
  const [campaign] = Object.keys(prints);
  const [first] = Object.keys(prints[campaign]);
  const edited = JSON.stringify({ v: 1, build: "b", base: prints[campaign][first], title: own.first, titleIn: own.locale, optional: true });
  const changes = world({
    "db/000005.ldb": table([["DynamicProperties", dynamicProperties({ [JSON.parse(text("manifest.json")).header.uuid]: { [`tzgq:e1:${campaign}:${first}`]: edited } })]], 5),
    "behavior_packs/quests/manifest.json": pack["Quests_BP/manifest.json"],
    "behavior_packs/quests/btb_project.json": pack["Quests_BP/btb_project.json"],
  });
  await menu();
  await page.locator("[data-game-edits-open]").click();
  await dialog.locator('input[type="file"]').setInputFiles({ name: "world.mcworld", mimeType: "application/octet-stream", buffer: Buffer.from(changes) });
  await page.waitForTimeout(1500);
  await shot("game-edits", { of: page.locator(".modal-panel") });
  await page.keyboard.press("Escape");

  await menu();
  await page.locator('[data-tour="new-project"]').click();
  await dialog.locator("select").first().selectOption("guideSample");
  await page.locator('[data-tour="create-submit"]').click();
  await page.locator("[data-guide-place]").waitFor();
  await page.locator(".guide-tree").getByText(own.recipes, { exact: true }).click();
  await page.waitForTimeout(2500);
  await shot("guide");
}

async function run(locale, phone) {
  const words = JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`, "utf8")), t = key => words[key], own = { ...names[locale], locale };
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
  if (phone === undefined) { await looks(page, t, shot); await context.close(); return; }
  if (phone === null) { await more(page, t, shot, own); await context.close(); return; }
  if (!phone) await sample(page, t, shot);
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
  for (const locale of ["zh_CN", "en_US"]) for (const phone of [false, true, undefined, null]) await run(locale, phone);
  const small = spawnSync("python3", ["-c", "import sys\nfrom PIL import Image\nfor f in sys.argv[1:]:\n  Image.open(f).convert('RGB').quantize(128, dither=0).save(f, optimize=True)", ...files], { stdio: "inherit" });
  if (small.status) throw Error("The pictures could not be made smaller");
  console.log(files.length + " pictures");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
