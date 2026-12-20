import { skipStartupDialogs } from "./helpers/startup.mjs";
import JSZip from "jszip";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const audio = await readFile("src/assets/challenge.ogg");
const id = createHash("sha256").update(audio).digest("hex");
const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1600, height: 980 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  await skipStartupDialogs(page);
  await page.addInitScript(() => {
    // Observe real media playback (including decoding), without simulating success.
    const play = HTMLMediaElement.prototype.play;
    window.previews = [];
    HTMLMediaElement.prototype.play = function () {
      window.previews.push(this);
      return play.call(this);
    };
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const button = name => page.getByRole("button", { name, exact: true });
  const tour = name => page.locator(`[data-tour="${name}"]`);
  const event = name => page.locator(`[data-sound-event="${name}"]`);
  const tab = name => page.locator(`[data-sound-tab="${name}"]`);
  const choice = name => page.locator(`[data-sound-id="${name}"]`);
  const field = name => page.locator(`[data-sound="${name}"]`);
  const dialog = page.getByRole("dialog");
  const save = async () => {
    await field("confirm").click();
    await dialog.waitFor({ state: "hidden" });
  };
  const backup = async () => {
    await tour("file-toggle").click();
    const download = page.waitForEvent("download");
    await tour("backup-export").click();
    return JSON.parse(await readFile(await (await download).path(), "utf8"));
  };
  const capture = async name => {
    if (process.env.SOUND_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${process.env.SOUND_SHOTS}/sound-${name}.png`, animations: "disabled" });
    }
  };
  const play = async () => {
    const count = await page.evaluate(() => window.previews.length);
    await field("preview").click();
    await page.waitForFunction(n => window.previews.length > n && window.previews.at(-1).currentTime > 0 &&
      !window.previews.at(-1).paused, count);
    assert.equal(await page.evaluate(() => window.previews.filter(p => !p.paused).length), 1);
  };
  const stopped = () => page.waitForFunction(() => window.previews.every(p => p.paused));

  await button("Appearance").click();
  await event("questComplete").click();
  await tab("vanilla").click();
  for (const key of ["random.orb", "random.levelup", "random.toast", "note.pling", "random.totem", "beacon.activate"]) {
    await choice(key).waitFor();
  }
  await choice("note.pling").click();
  assert.equal(await field("preview").isDisabled(), false);
  await field("volume").fill("0");
  assert.ok(await field("preview").isDisabled());
  await field("volume").fill("1");
  await capture("vanilla");
  await save();

  await event("chapterComplete").click();
  await tab("builtin").click();
  await choice(id).click();
  assert.equal(await page.evaluate(() => window.previews.length), 0);
  await field("volume").fill("0");
  assert.ok(await field("preview").isDisabled());
  await field("volume").fill("0.6");
  await field("pitch").fill("1.25");
  await capture("ui");
  await play();
  assert.ok(await field("preview").isDisabled());
  assert.deepEqual(await page.evaluate(() => {
    const p = window.previews.at(-1);
    return [p.volume, p.playbackRate];
  }), [0.6, 1.25]);
  await field("stop").click();
  await stopped();
  await play();
  await tab("imported").click();
  await stopped();
  await tab("builtin").click();
  await choice(id).click();
  await save();

  await event("rewardClaimed").click();
  await tab("imported").click();
  const upload = button("Import OGG");
  for (const [width, height] of [[1600, 980], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const control of [tab("imported"), upload]) {
      await control.locator("svg").waitFor();
      const box = await control.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width);
      if (width === 390) assert.ok(box.height >= 44);
      assert.ok(await control.evaluate(el => {
        const css = getComputedStyle(el);
        return css.borderStyle === "solid" && parseFloat(css.borderWidth) >= 1 && css.borderColor !== "rgba(0, 0, 0, 0)";
      }));
    }
    if (process.env.SOUND_SHOTS) for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.waitForFunction(mode => document.documentElement.dataset.theme === mode, colorScheme);
      await capture("upload-" + width + "-" + colorScheme);
    }
  }
  await page.setViewportSize({ width: 1600, height: 980 });
  const picker = page.waitForEvent("filechooser");
  await upload.click();
  await (await picker).setFiles({ name: "broken.ogg", mimeType: "audio/ogg", buffer: Buffer.from("not audio") });
  await dialog.getByRole("alert").filter({ hasText: "broken.ogg" }).waitFor();
  await field("file").setInputFiles({ name: "Victory.ogg", mimeType: "audio/ogg", buffer: audio });
  await choice(id).click();
  await dialog.getByText(/Recommended length/).waitFor();
  await capture("imported");
  await play();
  await save();
  await stopped();

  await button("Properties").click();
  await tour("tree").getByRole("button", { name: "Overworld Preparations", exact: true }).click();
  await event("chapterSound").click();
  await choice("inherit").waitFor();
  await choice("silent").click();
  await save();
  await event("chapterSound").click();
  assert.equal(await choice("silent").getAttribute("aria-pressed"), "true");
  await choice("inherit").click();
  await save();
  await event("chapterSound").click();
  assert.equal(await choice("inherit").getAttribute("aria-pressed"), "true");
  await tab("builtin").click();
  await choice(id).click();
  await field("pitch").fill("1.4");
  await capture("chapter");
  await save();
  await page.locator('[data-quest="ready"] svg').first().click();
  await event("completionSound").click();
  await choice("inherit").waitFor();
  await choice("silent").click();
  await capture("override");
  await save();
  const original = await backup();
  const sounds = project => project.blobs.filter(blob => blob.logicalId.startsWith("sound:"));
  const override = project => project.config.campaigns[0].quests.find(q => q.id === "ready").completionSound;
  assert.equal(original.config.sounds.questComplete.id, "note.pling");
  assert.equal(original.config.sounds.chapterComplete.source, "builtin");
  assert.equal(original.config.campaigns[0].chapters[0].completionSound.pitch, 1.4);
  assert.equal(original.config.sounds.rewardClaimed.source, "imported");
  assert.equal(original.config.sounds.rewardClaimed.id, id);
  assert.equal(override(original).source, "silent");
  assert.equal(sounds(original).length, 1);
  assert.equal(sounds(original)[0].logicalId, "sound:" + id);
  assert.deepEqual(Buffer.from(sounds(original)[0].base64, "base64"), audio);

  // A second project cannot see or back up the first project's sound library.
  await tour("file-toggle").click();
  await tour("new-project").click();
  await tour("create-name").fill("No imported audio");
  await tour("create-submit").click();
  await page.getByText("No imported audio", { exact: true }).first().waitFor();
  await button("Appearance").click();
  await event("rewardClaimed").click();
  await tab("imported").click();
  assert.equal(await choice(id).count(), 0);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  const blank = await backup();
  assert.deepEqual(sounds(blank), []);
  assert.equal(blank.config.sounds.questComplete.id, "random.orb");

  await tour("file-toggle").click();
  await tour("backup-import").click();
  await dialog.locator("input[type=file]").setInputFiles({
    name: "restore.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(original)),
  });
  await tour("backup-confirm").click();
  await dialog.waitFor({ state: "hidden" });
  await button("Appearance").click();
  await event("rewardClaimed").click();
  await tab("imported").click();
  await choice(id).click();
  assert.ok(await field("remove").isDisabled());
  await play();
  await page.keyboard.press("Escape");
  await stopped();
  await dialog.waitFor({ state: "hidden" });
  const restored = await backup();
  assert.deepEqual(sounds(restored), sounds(original));
  assert.deepEqual(restored.config.sounds, original.config.sounds);
  assert.deepEqual(override(restored), override(original));
  // Export from the restored project, including a shared built-in/import reference.
  await button("Export add-on").click();
  await dialog.waitFor();
  const confirm = dialog.getByRole("checkbox", { name: /export.*warning/i });
  if (await confirm.count()) await confirm.check();
  const pending = page.waitForEvent("download", { timeout: 30000 });
  await dialog.getByRole("button", { name: "Download" }).click();
  const zip = await JSZip.loadAsync(await readFile(await (await pending).path()));
  const root = "Quests_RP/sounds/";
  const path = "sounds/tzgq/" + id;
  assert.deepEqual(Object.keys(zip.files).filter(p => p.endsWith(".ogg")), ["Quests_RP/" + path + ".ogg"]);
  assert.deepEqual(await zip.file("Quests_RP/" + path + ".ogg").async("nodebuffer"), audio);
  const definitions = JSON.parse(await zip.file(root + "sound_definitions.json").async("string"));
  assert.deepEqual(definitions.sound_definitions["tzgq.sound." + id], { category: "ui", sounds: [{ name: path }] });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.httpServer.close();
}
