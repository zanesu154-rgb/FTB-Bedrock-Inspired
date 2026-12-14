import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { inspectSound } from "../../src/audio/vorbis";
import { challengeId, soundLimit } from "../../src/schema/sounds";

const sample = readFileSync("src/assets/challenge.ogg");

// Independent bitwise CRC so tests can make invalid streams with valid checksums.
function checksum(page: Buffer) {
  page.writeUInt32LE(0, 22);
  let crc = 0;
  for (const byte of page) {
    crc ^= byte << 24;
    for (let i = 0; i < 8; i++) crc = (crc << 1) ^ ((crc >>> 31) * 0x04c11db7);
  }
  page.writeUInt32LE(crc >>> 0, 22);
}

function audioPages(bytes: Buffer, visit: (page: Buffer) => void) {
  let pos = 0;
  while (pos < bytes.length) {
    const header = pos + 27;
    const n = bytes[pos + 26];
    const end = header + n + bytes.subarray(header, header + n).reduce((a, b) => a + b, 0);
    const page = bytes.subarray(pos, end);
    visit(page);
    checksum(page);
    pos = end;
  }
}

// Pad the vendor field enough to force six continuation pages, leaving
// the original audio, setup and comment entries untouched.
function padded(extra: number) {
  const header = sample.subarray(58, 85);
  const vendor = Buffer.alloc(395445 + extra, 32);
  const comment = Buffer.concat([sample.subarray(103, 114), vendor, sample.subarray(114, 208)]);
  comment.writeUInt32LE(12 + vendor.length, 7);
  const pages = [sample.subarray(0, 58)];
  const capacity = 255 * 255;
  for (let pos = 0; pos < comment.length; pos += capacity) {
    const chunk = comment.subarray(pos, pos + capacity);
    const last = chunk.length < capacity;
    const lengths = Buffer.alloc(Math.floor(chunk.length / 255), 255);
    const page = last
      ? Buffer.concat([header, lengths, Buffer.from([chunk.length % 255]), sample.subarray(86, 103), chunk, sample.subarray(208, 4433)])
      : Buffer.concat([header, lengths, chunk]);
    page[5] = pos ? 1 : 0;
    page[26] = lengths.length + (last ? 18 : 0);
    page.writeBigInt64LE(last ? 0n : -1n, 6);
    page.writeUInt32LE(pages.length, 18);
    checksum(page);
    pages.push(page);
  }
  const rest = Buffer.from(sample.subarray(4433));
  audioPages(rest, page => page.writeUInt32LE(page.readUInt32LE(18) + pages.length - 2, 18));
  return Buffer.concat([...pages, rest]);
}

it("preserves the original challenge bytes and identifies content independently of its filename", async () => {
  const result = await inspectSound(sample, "challenge.ogg");
  expect(result.id).toBe(challengeId);
  expect(result.duration).toBeCloseTo(6.80932, 5);
  expect(await inspectSound(sample, "renamed.OGG")).toEqual(result);
});

it("accepts a continued packet exactly at 500 KiB and rejects one additional byte", async () => {
  const exact = padded(0);
  expect(exact.length).toBe(soundLimit);
  expect((await inspectSound(exact, "exact.ogg")).duration).toBeCloseTo(6.80932, 5);
  const over = padded(1);
  expect(over.length).toBe(soundLimit + 1);
  await expect(inspectSound(over, "over.ogg")).rejects.toThrow(/over\.ogg/);
});

it("rejects disguised, empty, corrupted, truncated and concatenated files", async () => {
  const damaged = Buffer.from(sample);
  damaged[5000] ^= 1;
  await expect(inspectSound(sample, "wrong.mp3")).rejects.toThrow();
  for (const bytes of [Buffer.alloc(0), Buffer.from("OggS"), damaged, sample.subarray(0, -1), Buffer.concat([sample, sample])]) {
    await expect(inspectSound(bytes, "invalid.ogg")).rejects.toThrow(/invalid\.ogg/);
  }
});

it("checks stream identity, codec, page order, granules and flags even with valid CRCs", async () => {
  for (const [seq, offset] of [[0, 29], [1, 5], [1, 14], [2, 18], [2, 13], [8, 5]]) {
    const changed = Buffer.from(sample);
    audioPages(changed, page => { if (page.readUInt32LE(18) === seq) page[offset] ^= offset === 5 && seq === 8 ? 4 : 1; });
    await expect(inspectSound(changed, "invalid.ogg")).rejects.toThrow();
  }
});

it("checks browser decode success and duration against the final granule", async () => {
  const decode = vi.fn().mockRejectedValueOnce(new Error("decode"))
    .mockResolvedValueOnce({ duration: 1, sampleRate: 44100 })
    .mockResolvedValueOnce({ duration: 6.8093, sampleRate: 44100 });
  vi.stubGlobal("window", {});
  try {
    await expect(inspectSound(sample, "unsupported.ogg")).rejects.toThrow(/unsupported\.ogg/);
    vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = decode; });
    await expect(inspectSound(sample, "invalid.ogg")).rejects.toThrow();
    await expect(inspectSound(sample, "short.ogg")).rejects.toThrow();
    expect((await inspectSound(sample, "ok.ogg")).id).toBe(challengeId);
    expect(decode).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});
