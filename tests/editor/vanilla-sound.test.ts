import { afterEach, describe, expect, it, vi } from "vitest";
import { revision } from "../../scripts/name-shards";
import { vanillaSounds } from "../../src/schema/sounds";
import index from "../../src/schema/vanillaSoundIndex.generated.json";
import { clearVanillaSoundCache, loadVanillaSound, vanillaSoundRevision } from "../../src/editor/vanillaSound";

afterEach(() => {
  clearVanillaSoundCache();
  vi.unstubAllGlobals();
});

describe("vanilla sound index", () => {
  it("locks the same bedrock-samples revision as the name shards", () => {
    expect(index.revision).toBe(revision);
    expect(vanillaSoundRevision).toBe(revision);
  });

  it("lists every picker event or marks it missing", () => {
    for (const event of vanillaSounds) {
      const entry = index.events[event as keyof typeof index.events];
      expect(entry, event).toBeTruthy();
      if ("missing" in entry) expect(entry.missing).toBe(true);
      else {
        expect(entry.path).toMatch(/^sounds\//);
        expect([".fsb", ".ogg"]).toContain(entry.ext);
      }
    }
  });
});

describe("vanilla sound fetch", () => {
  const context = {
    decodeAudioData: async () => ({ duration: 0.2 }),
  } as unknown as AudioContext;

  it("falls back from jsDelivr to GitHub Raw", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(String(url));
      if (String(url).includes("jsdelivr")) return { ok: false };
      return { ok: true, arrayBuffer: async () => pcmBank() };
    });
    await loadVanillaSound("note.pling", context);
    expect(calls[0]).toContain("cdn.jsdelivr.net");
    expect(calls[1]).toContain("raw.githubusercontent.com");
    expect(calls[1]).toContain(revision);
  });

  it("reports when both official sources fail", async () => {
    vi.stubGlobal("fetch", async () => { throw Error("offline"); });
    await expect(loadVanillaSound("note.pling", context)).rejects.toThrow("offline");
  });
});

function pcmBank() {
  const data = new Uint8Array(32);
  new DataView(data.buffer).setInt16(0, 12, true);
  const name = new TextEncoder().encode("pling\0");
  const bytes = new Uint8Array(60 + 8 + 4 + name.length + data.length);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("FSB5"), 0);
  view.setUint32(4, 1, true);
  view.setUint32(8, 1, true);
  view.setUint32(12, 8, true);
  view.setUint32(16, 4 + name.length, true);
  view.setUint32(20, data.length, true);
  view.setUint32(24, 2, true);
  view.setBigUint64(60, (9n << 1n) | (1n << 34n), true);
  bytes.set(name, 60 + 8 + 4);
  bytes.set(data, 60 + 8 + 4 + name.length);
  return bytes.buffer;
}
