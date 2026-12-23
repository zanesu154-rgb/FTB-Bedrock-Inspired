import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({ locale: "zh-CN", viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: mobile, hasTouch: mobile });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    // The board uses bundled textures in this test. Release artwork has its own browser coverage.
    await page.route("**/editor-art/index.json", route => route.fulfill({ json: { blocks: [], items: [] } }));
    await page.clock.install();
    await skipStartupDialogs(page);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
    await page.locator(".package-shell").waitFor();
    if (!mobile) {
      await page.getByRole("button", { name: "外观", exact: true }).click();
      await page.getByRole("combobox", { name: "皮肤", exact: true }).selectOption("btb");
    }
    const tree = page.locator("#tree-panel").getByRole("button", { name: "悬赏榜", exact: true });
    if (!(await tree.isVisible())) await page.getByRole("button", { name: "项目 / 章节", exact: true }).click();
    await tree.click();
    await page.getByRole("button", { name: "启用悬赏榜" }).click();
    await page.locator("label").filter({ hasText: "刷新悬赏花费" }).locator("select").selectOption("item");
    await page.getByRole("spinbutton", { name: "花费", exact: true }).fill("7");
    await page.getByRole("checkbox", { name: "配置声望解锁" }).check();
    await page.getByRole("button", { name: /声望阈值/ }).click();
    await page.getByRole("spinbutton", { name: "声望阈值", exact: true }).fill("1");
    await page.getByRole("spinbutton", { name: "刷新悬赏折扣 (%)", exact: true }).fill("33");
    const editor = page.locator("#details-panel .bounty-editor");
    await editor.locator(".appearance-thumbnail img").waitFor();
    const addPool = await editor.getByRole("button", { name: "+ 悬赏池", exact: true }).boundingBox();
    const disable = await editor.getByRole("button", { name: "删除悬赏榜" }).boundingBox();
    assert.ok(disable.x >= addPool.x + addPool.width + 8 || disable.y >= addPool.y + addPool.height + 8);
    assert.equal(await page.locator(".canvas-content .bounty-editor").count(), 0);
    await editor.getByRole("button", { name: "新悬赏", exact: true }).click();
    const edit = editor.locator("[data-bounty-offer]");
    assert.equal(await edit.locator('option[value="cherry"]').first().textContent(), "樱花木");
    assert.equal(await edit.locator('option[value="common"]').first().textContent(), "普通");
    await edit.getByRole("button", { name: "选择…", exact: true }).click();
    const icons = page.getByRole("dialog", { name: "选择图标" });
    await icons.getByLabel("搜索图标").fill("岩浆块");
    assert.deepEqual(await icons.locator(".icon-grid button").evaluateAll(items => items.map(item => item.title)), ["minecraft:magma_block"]);
    await icons.getByLabel("搜索图标").fill("minecraft:diamond");
    await icons.locator('button[title="minecraft:diamond"]').click();
    assert.equal(await edit.locator(".bounty-icon-field input:not([type=file])").inputValue(), "minecraft:diamond");
    if (mobile) await edit.locator("label").filter({ hasText: "说明" }).locator("textarea").fill("第一段悬赏描述\n第二段悬赏描述");
    else {
      // On a computer the texts are edited on the bounty itself.
      assert.equal(await edit.locator("textarea").count(), 0);
      await edit.getByRole("button", { name: "打开详情", exact: true }).click();
      const inline = page.locator("[data-detail-editor]");
      await inline.getByRole("button", { name: "编辑说明", exact: true }).click();
      await inline.getByRole("textbox").fill("第一段悬赏描述\n第二段悬赏描述");
      await inline.getByRole("textbox").press("Control+Enter");
      await page.keyboard.press("Escape");
      await inline.waitFor({ state: "detached" });
    }
    await edit.locator("label").filter({ hasText: "告示牌材质" }).locator("select").selectOption("cherry");
    await edit.locator("label").filter({ hasText: "限时（游戏分钟）" }).locator("input").fill("0.1");
    await editor.locator(".bounty-back").click();
    await editor.locator(".bounty-cards").waitFor();
    await page.getByRole("button", { name: "玩家视角", exact: true }).click();
    const board = page.locator('[data-ui-control="tzgq_bounty_board"]');
    const offer = board.getByRole("button", {name: "新悬赏", exact: true});
    try {
      await board.waitFor();
      await offer.waitFor();
    } catch (error) {
      const status = await page.locator(".preview-message").allTextContents();
      const boardText = await board.allTextContents();
      throw new Error(`Bounty offer did not load (${mobile ? "mobile" : "desktop"}): ${[...status, ...boardText, ...errors].join(" / ")}`, { cause: error });
    }
    await board.locator('[data-ui-control="backing"][data-texture$="cherry_backing"]').waitFor();
    // Once the board is ready, timers only advance when the test advances the clock.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 30_000));
    assert.equal(await board.locator('[data-ui-control="backing"][data-texture$="cherry_backing"]').count(), 1);
    assert.equal(await board.locator('[data-ui-control="barrier"]').count(), 4);
    // The default skin draws its board as signs (docs/spec/bounty-signs.md); BTB keeps the earlier layout.
    const lockedText = mobile ? "需要声望 1" : "声望值未达标";
    await board.getByText(lockedText).waitFor();
    const controlsOverFrame = await board.evaluate(element => {
      const frame = element.querySelector(':scope > [data-ui-control="frame"]');
      return ['offer_icon', 'barrier', 'reputation_locked', 'caption'].filter(name => name !== 'reputation_locked' || !element.querySelector('[data-ui-control="signs_port"]')).map(name => {
        const control = element.querySelector(`[data-ui-control="${name}"]`);
        const { x, y, width, height } = control.getBoundingClientRect();
        // These layers are normally skipped by hit testing. Enable it briefly to read their paint order.
        frame.style.pointerEvents = control.style.pointerEvents = "auto";
        const stack = document.elementsFromPoint(x + width / 2, y + height / 2);
        frame.style.pointerEvents = control.style.pointerEvents = "";
        return stack.includes(control) && stack.indexOf(frame) > stack.indexOf(control);
      });
    });
    assert.ok(controlsOverFrame.length >= 3 && controlsOverFrame.every(Boolean));
    const proof = page.locator(".simulation-controls");
    await page.locator(".proof-tools summary").click();
    for (const [name, value] of [["预览刷新（游戏分钟）", "0.5"], ["预览失败补位（游戏分钟）", "0.25"], ["预览放弃补位（游戏分钟）", "0.2"]]) {
      const field = proof.getByRole("spinbutton", { name });
      await field.fill(value);
      await field.press("Tab");
    }
    const balance = proof.getByRole("spinbutton", { name: "预览刷新余额" });
    await balance.fill("6");
    await balance.press("Tab");
    await page.locator(".proof-tools summary").click();
    assert.equal(await board.locator('[data-ui-control="refresh_time"]').innerText(), "30s");
    const refresh = board.getByRole("button", { name: "刷新悬赏", exact: true });
    assert.equal(await refresh.isDisabled(), true);
    // The signs have a drawn disabled button; BTB dims the ordinary one.
    const inactive = board.locator('[data-ui-control="inactive_face"]');
    if (mobile) assert.match(await inactive.getAttribute("data-texture"), /sign_button_disabled$/);
    else assert.equal(await inactive.evaluate(node => getComputedStyle(node).opacity), "0.55");
    if (!mobile) {
      await refresh.hover();
      await refresh.getByText("你需要 7 x 绿宝石").waitFor();
    }
    await page.locator(".proof-tools summary").click();
    await balance.fill("5");
    await balance.press("Tab");
    await page.locator(".proof-tools summary").click();
    assert.equal(await refresh.isDisabled(), true);
    await page.locator(".proof-tools summary").click();
    await balance.fill("");
    await balance.press("Tab");
    await page.locator(".proof-tools summary").click();
    if (!mobile) {
      await refresh.hover();
      await refresh.getByText("消耗 7 x 绿宝石").waitFor();
    }
    await refresh.click();
    await offer.waitFor();
    if (!mobile) {
      await offer.hover();
      const tooltip = board.locator(".preview-tooltip").filter({ hasText: "第一段悬赏描述" });
      await tooltip.waitFor();
      assert.match(await tooltip.innerText(), /普通.*新悬赏/s);
      const inFront = await tooltip.evaluate(tip => {
        const slot = tip.closest('[data-ui-control^="bounty_slot_"]');
        const next = slot.nextElementSibling;
        const a = tip.getBoundingClientRect(), b = next.getBoundingClientRect();
        const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
        const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
        if (left >= right || top >= bottom) return false;
        tip.style.pointerEvents = next.style.pointerEvents = "auto";
        const stack = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2);
        tip.style.pointerEvents = next.style.pointerEvents = "";
        return stack.includes(tip) && stack.indexOf(next) > stack.indexOf(tip);
      });
      assert.ok(inFront, "A right-opening tooltip is painted above the adjacent slot");
    }
    await offer.click();
    const detail = page.locator('[data-ui-control^="tzgq_bounty_detail_"]');
    await detail.locator('[data-ui-control="description"]').filter({ hasText: "第二段悬赏描述" }).waitFor();
    assert.match(await detail.locator('[data-ui-control="description"]').innerText(), /第一段悬赏描述\n第二段悬赏描述/);
    await detail.getByRole("button", { name: "接取", exact: true }).click();
    await detail.locator('[data-ui-control="bounty_time"] [data-texture="textures/ui/timer"]').waitFor();
    await detail.getByRole("button", { name: "放弃", exact: true }).click();
    await detail.getByText("确认放弃这条悬赏？").waitFor();
    await detail.getByRole("button", { name: "确认", exact: true }).click();
    await board.locator('[data-ui-control="barrier"]').nth(4).waitFor();
    assert.ok((await board.locator('[data-ui-control="refill_timer"]').allTextContents()).includes("12s"));
    await page.clock.fastForward(13000);
    await offer.waitFor();
    await offer.click();
    await detail.getByRole("button", { name: "接取", exact: true }).click();
    await page.clock.fastForward(7000);
    await board.locator('[data-texture="textures/ui/redX1"] img').waitFor();
    assert.equal(await board.locator('[data-texture="textures/ui/redX1"] img').evaluate(img => img.naturalWidth), 12);
    await detail.getByRole("button", { name: "取消任务", exact: true }).click();
    await board.locator('[data-ui-control="barrier"]').nth(4).waitFor();
    assert.ok((await board.locator('[data-ui-control="refill_timer"]').allTextContents()).includes("15s"));
    await page.clock.fastForward(16000);
    await offer.click();
    await detail.getByRole("button", { name: "接取", exact: true }).click();
    await page.locator(".proof-tools summary").click();
    await proof.getByRole("button", { name: "设为可交付", exact: true }).click();
    await page.locator(".proof-tools summary").click();
    await detail.getByRole("button", { name: "领取", exact: true }).click();
    assert.equal(await board.locator('[data-ui-control="reputation"]').innerText(), "1");
    assert.equal(await board.getByText(lockedText).count(), 0);
    await page.locator(".proof-tools summary").click();
    await balance.fill("5");
    await balance.press("Tab");
    await page.locator(".proof-tools summary").click();
    assert.equal(await refresh.isEnabled(), true);
    if (!mobile) {
      await refresh.hover();
      await refresh.getByText("消耗 5 x 绿宝石").waitFor();
    }
    await board.getByRole("button", { name: "切换系列", exact: true }).click();
    const dialog = page.locator('[data-ui-control^="tzgq_modal_"]').filter({hasText: "悬赏榜"});
    await dialog.waitFor();
    const selected = dialog.locator('[data-ui-control="selected_caption"]');
    assert.match(await selected.innerText(), /悬赏榜\s*</);
    assert.equal(await selected.getByText("<", { exact: true }).evaluate(marker => getComputedStyle(marker).color), "rgb(85, 255, 85)");
    assert.equal(await dialog.locator('[data-ui-control="current_campaign"]').count(), 0);
    const campaignRow = dialog.locator('[data-ui-control="modal_button_0"]');
    const campaign = await campaignRow.getByRole("button").getAttribute("aria-label");
    await campaignRow.getByRole("button").click();
    await page.getByRole("button", { name: "切换系列", exact: true }).click();
    assert.equal((await selected.innerText()).trim(), `${campaign} <`);
    assert.equal(await editor.count(), 0);
    assert.deepEqual(errors, []);
    console.log(`${mobile ? "mobile" : "desktop"} generated bounty board, tooltip/detail, timer and series switch passed`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
