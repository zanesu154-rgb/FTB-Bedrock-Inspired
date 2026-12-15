import { afterEach, expect, it, vi } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import {
  getReleaseArt, loadPackReleaseIcons, loadReleaseArt, releaseArtDownloadFailed, resetReleaseArtForTests,
} from "../../src/editor/releaseArt";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, withLang } from "../helpers";

afterEach(() => {
  resetReleaseArtForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("loads the index after one timeout", async () => {
  vi.useFakeTimers();
  let calls = 0;
  vi.stubGlobal("fetch", () => {
    calls++;
    if (calls === 1) return Promise.reject(new DOMException("The operation was aborted", "TimeoutError"));
    return Promise.resolve(new Response(JSON.stringify({ blocks: ["stone"], items: ["clock", "clock_32"] }), { status: 200 }));
  });
  await loadReleaseArt();
  expect(getReleaseArt()).toBeUndefined();
  expect(releaseArtDownloadFailed()).toBe(true);
  await vi.advanceTimersByTimeAsync(2000);
  expect(calls).toBe(2);
  expect(getReleaseArt()?.items.has("clock")).toBe(true);
  expect(getReleaseArt()?.items.has("clock_32")).toBe(true);
  expect(releaseArtDownloadFailed()).toBe(false);
});

it("retries a texture once, then keeps a single warning and still exports", async () => {
  let clockTries = 0;
  vi.stubGlobal("fetch", (url: string) => {
    if (String(url).endsWith("index.json")) {
      return Promise.resolve(new Response(JSON.stringify({ blocks: [], items: ["clock_32"] }), { status: 200 }));
    }
    clockTries++;
    return Promise.resolve(new Response("", { status: 503 }));
  });
  const config = minimal();
  config.campaigns[0].quests[0].conditions = [
    { id: "night", type: "kill", entityId: "minecraft:zombie", count: 1, when: { time: "night" } },
    { id: "again", type: "break_block", blockId: "minecraft:stone", count: 1, when: { time: "night" } },
  ];
  const loaded = await loadPackReleaseIcons(config);
  expect(clockTries).toBe(2);
  expect(loaded.icons.has("minecraft:clock_32")).toBe(false);
  expect(releaseArtDownloadFailed()).toBe(true);
  const issues = validate(config, {
    ...withLang(config),
    timeIcons: { day: true, night: false, nightKnownMissing: false, downloadFailed: true },
  });
  expect(issues.filter(issue => issue.code === "when.art" || issue.code === "when.art.download")).toEqual([
    expect.objectContaining({ severity: "warning", code: "when.art.download" }),
  ]);
  const packed = await buildPackFiles({
    config, ...withLang(config), template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity(),
    releaseIcons: loaded.icons, releaseArt: getReleaseArt(), releaseArtFailed: true,
  }, true);
  expect(packed.files.has("Quests_RP/textures/tzgq/time_night.png")).toBe(false);
  expect(JSON.stringify(packed.chestUi)).not.toContain("time_night");
});
