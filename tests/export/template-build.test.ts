import { afterEach, describe, expect, it, vi } from "vitest";
import { CLIENT_BUILD, loadTemplate, STALE_BUILD_MESSAGE } from "../../src/export/loadTemplate";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate as loadLocalTemplate } from "../helpers";

describe("template anti-cache and build verification", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects export when template/build.json mismatches the client build", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(init?.cache).toBe("no-cache");
      if (url.endsWith("template/build.json")) {
        return new Response(JSON.stringify({ build: "outdated-other-hash" }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadTemplate("current-hash")).rejects.toThrow(STALE_BUILD_MESSAGE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("loads template files with cache: no-cache when build.json matches", async () => {
    const calls: { url: string; cache?: RequestCache }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, cache: init?.cache });
      if (url.endsWith("template/build.json")) {
        return new Response(JSON.stringify({ build: CLIENT_BUILD }), { status: 200 });
      }
      if (url.endsWith("template/manifest.json")) {
        return new Response(JSON.stringify(["Quests_BP/scripts/main.js"]), { status: 200 });
      }
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    }));
    const files = await loadTemplate(CLIENT_BUILD);
    expect(files.get("Quests_BP/scripts/main.js")).toEqual(new Uint8Array([1, 2, 3]));
    expect(calls.every(entry => entry.cache === "no-cache")).toBe(true);
    expect(calls).toHaveLength(3);
  });

  it("writes the build id into Quests_BP/scripts/generated/build.js and logs it from main.js", async () => {
    const { lang, skin } = context();
    const { files } = await buildPackFiles({
      config: loadSampleConfig(), lang, skin, buildId: "abc1234",
      identity: newIdentity(), template: loadLocalTemplate(), loadFrame: loadPublicFrame,
    });
    const buildJs = new TextDecoder().decode(files.get("Quests_BP/scripts/generated/build.js"));
    const mainJs = new TextDecoder().decode(files.get("Quests_BP/scripts/main.js"));
    expect(buildJs).toBe('export const buildId = "abc1234";\n');
    expect(mainJs).toContain('import { buildId } from "./generated/build.js"');
    expect(mainJs).toContain("console.log(`BTB build ${buildId}`)");
  });
});
