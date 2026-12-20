import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

function pcmBank() {
  const data = Buffer.alloc(32);
  data.writeInt16LE(12, 0);
  const name = Buffer.from("pling\0");
  const bytes = Buffer.alloc(60 + 8 + 4 + name.length + data.length);
  bytes.write("FSB5", 0);
  bytes.writeUInt32LE(1, 4);
  bytes.writeUInt32LE(1, 8);
  bytes.writeUInt32LE(8, 12);
  bytes.writeUInt32LE(4 + name.length, 16);
  bytes.writeUInt32LE(data.length, 20);
  bytes.writeUInt32LE(2, 24);
  bytes.writeBigUInt64LE((9n << 1n) | (1n << 34n), 60);
  name.copy(bytes, 60 + 8 + 4);
  data.copy(bytes, 60 + 8 + 4 + name.length);
  return bytes;
}

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(12000);
  await skipStartupDialogs(page);
  const bank = pcmBank();
  await page.route("https://cdn.jsdelivr.net/**", route => route.fulfill({ status: 200, body: bank, headers: { "access-control-allow-origin": "*" } }));
  await page.addInitScript(() => {
    window.audioStarts = [];
    window.AudioContext = class {
      constructor() { this.destination = {}; }
      createGain() {
        const gain = { value: 1 };
        window.lastGain = gain;
        return { gain, connect() {} };
      }
      createBufferSource() {
        const source = {
          buffer: null,
          playbackRate: { value: 1 },
          connect() {},
          start() { window.audioStarts.push({ gain: window.lastGain.value, rate: this.playbackRate.value }); },
          stop() {},
        };
        return source;
      }
      decodeAudioData() { return Promise.resolve({ duration: 0.05, length: 1, sampleRate: 48000, numberOfChannels: 1 }); }
      close() { return Promise.resolve(); }
    };
    navigator.clipboard.writeText = async text => { window.copiedCommand = text; };
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  await page.getByRole("button", { name: "外观", exact: true }).click();
  await page.locator('[data-sound-event="questComplete"]').click();
  await page.locator('[data-sound-tab="vanilla"]').click();
  await page.locator('[data-sound-id="note.pling"]').click();
  const previewButton = page.locator('[data-sound="preview"]');
  const copyButtons = page.locator("[data-sound-copy]");
  assert.equal(await previewButton.isDisabled(), false);
  assert.equal(await copyButtons.count(), 0);
  await page.locator('[data-sound="volume"]').fill("0.4");
  await page.locator('[data-sound="pitch"]').fill("1.5");
  await previewButton.click();
  await page.waitForFunction(() => window.audioStarts.length === 1);
  assert.deepEqual(await page.evaluate(() => window.audioStarts[0]), { gain: 0.4, rate: 1.5 });
  assert.equal(await copyButtons.count(), 0);
  await page.locator('[data-sound="volume"]').fill("0");
  assert.ok(await previewButton.isDisabled());
  assert.equal(await copyButtons.count(), 0);
  await page.locator('[data-sound="volume"]').fill("0.4");
  await page.getByText("原版音频由浏览器从 Mojang 官方 bedrock-samples 仓库读取，本站不存储").waitFor();

  await page.unroute("https://cdn.jsdelivr.net/**");
  await page.route("https://cdn.jsdelivr.net/**", route => route.abort());
  await page.route("https://raw.githubusercontent.com/**", route => route.abort());
  await page.locator('[data-sound-id="random.orb"]').click();
  assert.equal(await copyButtons.count(), 0);
  await previewButton.click();
  await page.getByText("无法连接官方音频源，不影响游戏内播放").waitFor();
  const copy = page.locator('[data-sound-copy="random.orb"]');
  await copy.waitFor();
  assert.equal(await copyButtons.count(), 1);
  await page.locator('[data-sound="volume"]').fill("0");
  assert.ok(await copy.isDisabled());
  await page.locator('[data-sound="volume"]').fill("0.4");
  await copy.click();
  assert.equal(await page.evaluate(() => window.copiedCommand), "/playsound random.orb @s ~ ~ ~ 0.4 1.5");
  await page.getByText("已复制，在游戏聊天栏粘贴即可试听").waitFor();
  await page.locator('[data-sound-tab="builtin"]').click();
  assert.equal(await copyButtons.count(), 0);
} finally {
  await browser.close();
  await server.close();
}
