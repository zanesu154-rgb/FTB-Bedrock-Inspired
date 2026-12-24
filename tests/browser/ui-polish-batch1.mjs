import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1640, height: 1000 }, colorScheme: "dark" });
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);

    // Wait for editor shell and ensure dark mode is active
    await page.locator(".workspace").waitFor();
    const theme = await page.evaluate(() => document.documentElement.dataset.theme || "dark");
    assert.equal(theme, "dark", "Editor theme should be dark when prefers-color-scheme is dark");

    // Switch to edit mode and select a quest so the quest inspector (任务属性区) is visible
    await page.getByRole("button", { name: "编辑", exact: true }).click();
    const questNode = page.locator(".canvas-node, [data-quest-id]").first();
    if (await questNode.count()) {
      await questNode.click();
    } else {
      await page.locator(".tree-btn").last().click();
    }
    await page.locator(".inspector-quest .switch-row").first().waitFor();

    // 1. Dark mode text color: body, form labels, card titles, sidebar text must be rgb(245, 244, 238)
    const darkColors = await page.evaluate(() => {
      const colorOf = selector => {
        const el = document.querySelector(selector);
        return el ? getComputedStyle(el).color : null;
      };
      return {
        body: getComputedStyle(document.body).color,
        fieldLabel: colorOf(".inspector-quest .field"),
        sidebarText: colorOf(".tree-btn"),
        sectionTitle: colorOf(".inspector h2, .inspector h3, .section-head"),
        checkboxLabel: colorOf(".inspector-quest .switch-row > span"),
      };
    });
    assert.equal(darkColors.body, "rgb(245, 244, 238)", `body color: ${darkColors.body}`);
    assert.equal(darkColors.fieldLabel, "rgb(245, 244, 238)", `.field color: ${darkColors.fieldLabel}`);
    assert.equal(darkColors.sidebarText, "rgb(245, 244, 238)", `.tree-btn color: ${darkColors.sidebarText}`);
    assert.equal(darkColors.checkboxLabel, "rgb(245, 244, 238)", `.switch-row > span color: ${darkColors.checkboxLabel}`);
    if (darkColors.sectionTitle) {
      assert.equal(darkColors.sectionTitle, "rgb(245, 244, 238)", `section title color: ${darkColors.sectionTitle}`);
    }

    // 2. Quest inspector checkboxes: each on its own row, no overlap, vertical center diff <= 1px
    const checkSwitchRows = async (themeLabel) => {
      const rows = await page.evaluate(() => {
        return [...document.querySelectorAll(".inspector-quest .switch-row:not([data-related] *)")].map(label => {
          const input = label.querySelector('input[type="checkbox"]');
          const img = label.querySelector("img");
          const span = label.querySelector("span");
          const rect = el => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height, cy: r.y + r.height / 2 };
          };
          return {
            text: span?.textContent?.trim() ?? label.textContent?.trim(),
            row: rect(label),
            input: rect(input),
            img: rect(img),
            span: rect(span),
          };
        });
      });
      assert.ok(rows.length === 5, `${themeLabel}: expected 5 quest switch rows, got ${rows.length}`);
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        assert.ok(r.input && r.span, `${themeLabel}: row ${r.text} missing input or span`);
        if (i > 0) {
          assert.ok(r.row.y >= rows[i - 1].row.y + rows[i - 1].row.h - 1,
            `${themeLabel}: row "${r.text}" (${r.row.y}) should be on a new line below "${rows[i - 1].text}"`);
        }
        assert.ok(Math.abs(r.input.cy - r.span.cy) <= 1,
          `${themeLabel}: "${r.text}" checkbox cy (${r.input.cy}) vs text cy (${r.span.cy}) diff > 1px`);
        if (r.img) {
          assert.ok(r.input.x + r.input.w <= r.img.x + 0.5,
            `${themeLabel}: "${r.text}" checkbox right (${r.input.x + r.input.w}) overlaps icon left (${r.img.x})`);
          assert.ok(Math.abs(r.input.cy - r.img.cy) <= 1,
            `${themeLabel}: "${r.text}" checkbox cy (${r.input.cy}) vs icon cy (${r.img.cy}) diff > 1px`);
          assert.ok(r.img.x + r.img.w <= r.span.x + 0.5,
            `${themeLabel}: "${r.text}" icon overlaps text`);
        } else {
          assert.ok(r.input.x + r.input.w <= r.span.x + 0.5,
            `${themeLabel}: "${r.text}" checkbox overlaps text`);
        }
      }
    };

    await checkSwitchRows("dark");

    // Check "可重复" -> CooldownField appears on next line and is indented
    const repeatableLabel = page.locator(".inspector-quest .switch-row", { hasText: "可重复" });
    const repeatableInput = repeatableLabel.locator('input[type="checkbox"]');
    if (!(await repeatableInput.isChecked())) {
      await repeatableInput.check();
    }
    const indentBox = page.locator(".inspector-quest .field-indent").first();
    await indentBox.waitFor();
    const [repBox, coolBox] = await Promise.all([repeatableLabel.boundingBox(), indentBox.boundingBox()]);
    assert.ok(coolBox.y >= repBox.y + repBox.height - 1, "CooldownField should be on the next line below 可重复");
    assert.ok(coolBox.x >= repBox.x + 16, `CooldownField (${coolBox.x}) should be indented relative to 可重复 (${repBox.x})`);

    // Switch to light theme and verify checkboxes remain aligned without overlap
    await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
    await checkSwitchRows("light");

    console.log("ui-polish-batch1 browser check passed.");
  } finally {
    await browser.close();
  }
} finally {
  server.httpServer.close();
}
