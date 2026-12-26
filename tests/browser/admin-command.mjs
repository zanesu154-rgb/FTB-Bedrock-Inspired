import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";
import { skipStartupDialogs } from "./helpers/startup.mjs";

// "Copy admin command" for quests and chapters. docs/spec/admin-commands.md
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "localhost", port: 0 } });
const url = "http://localhost:" + server.httpServer.address().port + base;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const context = await browser.newContext({ locale: "en-US", viewport: { width: 1500, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  await skipStartupDialogs(context);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(url);
  const node = page.locator("[data-quest]").first();
  await node.waitFor();
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  const choose = async state => {
    const menu = page.locator(".editor-context-menu");
    await menu.getByRole("menuitem", { name: /Copy admin command/ }).click();
    if (process.env.BOARD_SHOTS) await page.screenshot({ path: process.env.BOARD_SHOTS + "/admin-menu.png" });
    await menu.getByRole("menuitem", { name: state, exact: true }).click();
    await page.getByText(/In the game you need operator rights/).first().waitFor();
  };
  const id = await node.getAttribute("data-quest");
  await node.click({ button: "right" });
  await choose("Ready to claim");
  assert.match(await copied(), new RegExp(`^/tzgq:set_quest claimable ${id} @s [a-z0-9_]+$`));
  await page.locator(".tree-entry").nth(1).click({ button: "right" });
  await choose("Unlocked");
  assert.match(await copied(), /^\/tzgq:set_chapter unlocked [a-z0-9_]+ @s [a-z0-9_]+$/);
  console.log("admin command ok");
} finally {
  await browser.close();
  await server.close();
}
