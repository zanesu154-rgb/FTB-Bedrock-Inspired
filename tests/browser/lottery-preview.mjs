import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { decode } from "fast-png";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });

async function assertDrawnAbove(front, back) {
  const isAbove = await front.evaluate((foreground, background) => {
    const a = foreground.getBoundingClientRect(), b = background.getBoundingClientRect();
    const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
    const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
    if (left >= right || top >= bottom) return false;
    const targets = [foreground, background];
    const saved = targets.map(node => node.style.pointerEvents);
    targets.forEach(node => { node.style.pointerEvents = "auto"; });
    const stack = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2);
    targets.forEach((node, index) => { node.style.pointerEvents = saved[index]; });
    return stack.includes(foreground) && stack.indexOf(background) > stack.indexOf(foreground);
  }, await back.elementHandle());
  assert.ok(isAbove, `${front} should be painted above ${back} where they overlap`);
}

try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(6000);
  const backup = JSON.parse(await readFile("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
  backup.skinId = "btb";
  // Leave room on the right so the cooldown tooltip overlaps the close icon instead of flipping left.
  backup.bookTarget = { kind: "custom", width: 800, height: 280 };
  backup.config.schemaVersion = 2;
  backup.view.preview = "claimable";
  const campaign = backup.config.campaigns[0];
  const quest = campaign.quests.find(entry => entry.id === "ready");
  quest.repeatable = { cooldownSec: 1800 };
  quest.optional = true;
  // Route one of the outgoing connections behind a different quest node.
  for (const [id, x] of [["ready", 30], ["hunter", 75], ["supplies", 125]]) {
    Object.assign(campaign.quests.find(entry => entry.id === id), { x, y: 60 });
  }
  Object.assign(campaign.chapters[0].pages[0].edges[0], { route: "manual", waypoints: [{ x: 52, y: 60 }, { x: 102, y: 60 }] });
  quest.rewards = [{ id: "draw", type: "random", pool: ["apple", "iron_ingot", "diamond"].map(id => ({
    reward: { type: "item", itemId: `minecraft:${id}`, count: "2-6" }, weight: 1,
  })) }];
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.locator(".file-menu > summary").click();
  await page.getByRole("button", { name: "导入备份", exact: true }).click();
  const importDialog = page.getByRole("dialog", { name: "导入备份" });
  await importDialog.locator('input[type="file"]').setInputFiles({
    name: "lottery.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)),
  });
  await importDialog.getByRole("button", { name: "导入", exact: true }).click();
  await importDialog.waitFor({ state: "hidden" });
  const hunter = '.package-node:has([data-preview-quest="hunter"]) > [data-ui-control="frame"]';
  const ready = '[data-preview-quest="ready"]';
  const svg = page.locator(".quest-map-svg");
  await svg.locator('[data-quest="ready"]').hover();
  const editedEdge = svg.locator('[data-hover-edge="outgoing"]').first();
  await editedEdge.waitFor();
  await assertDrawnAbove(svg.locator(hunter), editedEdge);

  await page.getByRole("button", { name: "玩家视角", exact: true }).click();
  const readyButton = page.locator(`button${ready}`);
  await readyButton.hover();
  const edge = page.locator(`[data-ui-control^="preview_edges_action_"]:has(+ .package-node > ${ready}) [data-ui-control="hover_edge_0"]`);
  await edge.waitFor();
  await assertDrawnAbove(page.locator(hunter), edge);

  await readyButton.click();
  const repeatable = page.locator('[data-ui-control="tag_repeatable_tip"]');
  await repeatable.hover();
  await assertDrawnAbove(repeatable.locator(".preview-tooltip"), page.locator('[data-ui-control="body"] [data-ui-control="close_icon"]'));
  console.log("Editor edges stay below node art and the repeatable tip stays above the close icon.");
  await page.locator('[data-ui-control="reward_target_0"] button').click();
  const reel = page.locator('[data-ui-control="reel"]');
  await reel.locator('[data-ui-control="idle_strip"]').waitFor();

  // Place equally spaced icons across both clipping edges of the reel.
  await reel.locator('[data-ui-control="idle_strip"]').evaluate(strip => {
    const [animation] = strip.getAnimations();
    animation.pause();
    animation.currentTime = 500;
  });

  for (const width of [1350, 1441, 1640]) {
    await page.setViewportSize({ width, height: 900 });
    // Let the resize observer and preview transforms settle before sampling screen pixels.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const rect = await reel.boundingBox();
    const visible = decode(await page.screenshot());
    await reel.evaluate(node => { node.style.visibility = "hidden"; });
    const background = decode(await page.screenshot());

    const x1 = Math.floor(rect.x), x2 = Math.ceil(rect.x + rect.width) - 1;
    const difference = (start, end) => {
      let largest = 0;
      for (let y = Math.ceil(rect.y + 4); y < Math.floor(rect.y + rect.height - 4); y++) {
        for (let x = start; x <= end; x++) {
          const offset = (y * visible.width + x) * visible.channels;
          for (let channel = 0; channel < 3; channel++) {
            largest = Math.max(largest, Math.abs(visible.data[offset + channel] - background.data[offset + channel]));
          }
        }
      }
      return largest;
    };
    assert.ok(difference(x1 + 12, x2 - 12) > 30, "prize icons are visible in the reel");
    const edges = [difference(x1, x1 + 1), difference(x2 - 1, x2)];
    assert.ok(edges.every(delta => delta <= 8), `viewport ${width}: reel edges differ from background by ${edges.join(", ")}`);
    await reel.evaluate(node => { node.style.visibility = ""; });
  }
  console.log("Lottery icons fade into the dialog background at both edges.");
  await page.getByRole("button", { name: "抽奖", exact: true }).click();
  await page.locator('[data-ui-control="spinning"] button').click();
  const count = page.locator('[data-ui-control^="lottery_count_"]');
  await count.waitFor();
  assert.equal((await count.textContent()).trim(), "2-6");
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
