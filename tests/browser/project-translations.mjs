import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1560, height: 960 } });
  page.setDefaultTimeout(12000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const button = name => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const locale = page.locator(".locale-picker");
  const key = "tzgq.campaign.trail.supplies";
  const field = page.locator(`[data-lang-key="${key}"] input`);

  // Import a real v1 backup and make sure the two original texts stay separate.
  const legacy = "public/downloads/tzgq-tree-preview-backup.json";
  assert.equal(JSON.parse(await readFile(legacy, "utf8")).backupVersion, 1);
  await page.locator(".main-menu > summary:visible").first().click();
  await button("Restore backup").click();
  await dialog.locator("input[type=file]").setInputFiles(legacy);
  await button("Import").click();
  await dialog.waitFor({ state: "hidden" });
  await button("Language").click();
  for (const [id, text] of [["zh_CN", "远征补给"], ["en_US", "Field Supplies"]]) {
    await locale.selectOption(id);
    assert.equal(await field.inputValue(), text);
  }

  await locale.selectOption("ja_JP");
  assert.equal(await field.inputValue(), "");
  assert.equal(await field.getAttribute("placeholder"), "Field Supplies");
  await field.focus();
  await field.blur();
  assert.equal(await field.inputValue(), "");
  await locale.selectOption("en_US");
  await button("Export translations as CSV").click();
  await dialog.getByLabel("Source language").selectOption("en_US");
  await dialog.getByLabel("Target language").selectOption("ja_JP");
  const pending = page.waitForEvent("download");
  await button("Download").click();
  const bytes = await readFile(await (await pending).path());
  assert.deepEqual([...bytes.subarray(0, 3)], [239, 187, 191]);
  const [columns, ...entries] = parse(bytes, { bom: true });
  const row = entries.find(([id]) => id === key);
  assert.deepEqual(row.slice(0, 5), [key, "en_US", "Field Supplies", "ja_JP", ""]);

  // A valid pair of translations and one invalid line in a semicolon-delimited Excel file.
  const translated = [["ja_JP", "遠征の物資"], ["vi_VN", "Tiếp tế cho chuyến đi"]];
  const csv = [columns, ...translated.map(([id, text]) => [...row.slice(0, 3), id, text, row[5]]),
    [...row.slice(0, 3), "fr_FR", "Contenu %42", row[5]]].map(fields => fields.join(";")).join("\r\n");
  async function openPreview() {
    const chosen = page.waitForEvent("filechooser");
    await button("Import translations from CSV").click();
    await (await chosen).setFiles({ name: "mixed.csv", mimeType: "text/csv", buffer: Buffer.from("sep=;\r\n" + csv) });
    await dialog.getByText(/Invalid formatting or placeholders/).waitFor();
    assert.deepEqual(await dialog.locator("tfoot td").allTextContents(), ["2", "0", "0", "1", "3"]);
    assert.equal(await button("Confirm import (2)").isDisabled(), true);
  }

  async function verify(applied) {
    for (const [id, text] of [...translated, ["fr_FR", ""]]) {
      await locale.selectOption(id);
      assert.equal(await field.inputValue(), applied ? text : "");
      if (!applied || !text) assert.equal(await field.getAttribute("placeholder"), "Field Supplies");
    }
  }

  await openPreview();
  await button("Cancel").click();
  await verify(false);
  await openPreview();
  await dialog.getByLabel("Exclude problem records and import only valid translations").check();
  if (process.env.CSV_SCREENSHOT) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: process.env.CSV_SCREENSHOT });
  }
  await button("Confirm import (2)").click();
  await dialog.waitFor({ state: "hidden" });
  await verify(true);
  await button("Undo").click();
  await verify(false);
  await button("Redo").click();
  await verify(true);

  // A partially translated locale is a real source, but exporting it needs explicit exclusion.
  await locale.selectOption("ja_JP");
  await button("Export translations as CSV").click();
  assert.equal(await dialog.getByLabel("Source language").inputValue(), "ja_JP");
  assert.equal(await button("Download").isDisabled(), true);
  await dialog.getByLabel("Exclude keys without source text").check();
  assert.equal(await button("Download").isEnabled(), true);
  await button("Cancel").click();

  // A genuine source edit invalidates the earlier export without corrupting its fingerprints.
  await locale.selectOption("en_US");
  await field.fill("New supplies");
  await field.press("Enter");
  const stale = [columns, ...translated.map(([id, text]) => [...row.slice(0, 3), id, text + "!", row[5]])];
  await page.locator('.prop input[accept*="csv"]').setInputFiles({
    name: "stale.csv", mimeType: "text/csv", buffer: Buffer.from(stale.map(fields => fields.join(",")).join("\n")),
  });
  const approve = dialog.getByLabel("Import this translation despite the source change");
  await approve.first().waitFor();
  assert.equal(await approve.count(), 2);
  assert.deepEqual(await dialog.locator("details").first().locator("dd").allTextContents(),
    ["Field Supplies", "New supplies", "遠征の物資", "遠征の物資!"]);
  await approve.first().check();
  await dialog.locator('form[aria-busy="false"]').waitFor();
  assert.deepEqual(await dialog.locator("tfoot td").allTextContents(), ["0", "1", "0", "1", "2"]);
  await dialog.getByLabel("Exclude problem records and import only valid translations").check();
  await button("Confirm import (1)").click();
  await dialog.waitFor({ state: "hidden" });
  await locale.selectOption("ja_JP");
  assert.equal(await field.inputValue(), "遠征の物資!");
  await locale.selectOption("vi_VN");
  assert.equal(await field.inputValue(), "Tiếp tế cho chuyến đi");
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
