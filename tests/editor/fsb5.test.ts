import { describe, expect, it } from "vitest";
import { fsb5ToWav, parseFsb5 } from "../../src/editor/fsb5";

function bank(options: { codec: number; channels: number; rateIndex?: number; rate?: number; samples: number; data: Uint8Array; name?: string }) {
  const name = options.name ?? "tone";
  const extra = options.rate !== undefined;
  const sampleHeader = new Uint8Array(8 + (extra ? 8 : 0));
  const view = new DataView(sampleHeader.buffer);
  const channelCode = options.channels === 1 ? 0 : options.channels === 2 ? 1 : 0;
  let packed = BigInt(options.rateIndex ?? 9) << 1n;
  packed |= BigInt(channelCode) << 5n;
  packed |= BigInt(options.samples) << 34n;
  if (extra || options.channels > 2) packed |= 1n;
  view.setBigUint64(0, packed, true);
  let headerSize = 8;
  if (options.channels > 2) {
    const more = extra ? 1 : 0;
    view.setUint32(headerSize, more | (1 << 1) | (1 << 25), true);
    sampleHeader[headerSize + 4] = options.channels;
    headerSize += 5;
  }
  if (extra) {
    const sized = new Uint8Array(headerSize + 8);
    sized.set(sampleHeader.subarray(0, headerSize));
    const extraView = new DataView(sized.buffer);
    extraView.setUint32(headerSize, (4 << 1) | (2 << 25), true);
    extraView.setInt32(headerSize + 4, options.rate!, true);
    return finish(options.codec, sized, options.data, name);
  }
  return finish(options.codec, sampleHeader.subarray(0, headerSize), options.data, name);
}

function finish(codec: number, sampleHeader: Uint8Array, data: Uint8Array, name: string) {
  const nameBytes = new TextEncoder().encode(name + "\0");
  const nameTable = new Uint8Array(4 + nameBytes.length);
  new DataView(nameTable.buffer).setUint32(0, 4, true);
  nameTable.set(nameBytes, 4);
  const padded = new Uint8Array(Math.ceil(data.length / 32) * 32);
  padded.set(data);
  const bytes = new Uint8Array(60 + sampleHeader.length + nameTable.length + padded.length);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("FSB5"), 0);
  view.setUint32(4, 1, true);
  view.setUint32(8, 1, true);
  view.setUint32(12, sampleHeader.length, true);
  view.setUint32(16, nameTable.length, true);
  view.setUint32(20, padded.length, true);
  view.setUint32(24, codec, true);
  bytes.set(sampleHeader, 60);
  bytes.set(nameTable, 60 + sampleHeader.length);
  bytes.set(padded, 60 + sampleHeader.length + nameTable.length);
  return bytes.buffer;
}

function pcmOf(wav: ArrayBuffer) {
  return [...new Int16Array(wav, 44)];
}

describe("FSB5 decoder", () => {
  it("parses the header, name table and a PCM16 sample", () => {
    const data = new Uint8Array(8);
    const view = new DataView(data.buffer);
    view.setInt16(0, 1000, true);
    view.setInt16(2, -2000, true);
    view.setInt16(4, 300, true);
    view.setInt16(6, -40, true);
    const bytes = bank({ codec: 2, channels: 2, samples: 2, data });
    const parsed = parseFsb5(bytes);
    expect(parsed.version).toBe(1);
    expect(parsed.codec).toBe(2);
    expect(parsed.samples[0]).toMatchObject({ name: "tone", channels: 2, sampleRate: 48000, samples: 2 });
    expect(pcmOf(fsb5ToWav(bytes))).toEqual([1000, -2000, 300, -40]);
  });

  it("decodes a hand-built FADPCM frame and keeps stereo frames interleaved", () => {
    const frame = (nibble: number, coef: number) => {
      const bytes = new Uint8Array(0x8c);
      bytes[0] = coef;
      bytes.fill(nibble | (nibble << 4), 12);
      return bytes;
    };
    // Shift 0 and coefficient set 0: nibble 1 scales to 64, then 64 >> 6 = 1.
    const mono = fsb5ToWav(bank({ codec: 16, channels: 1, samples: 2, data: frame(1, 0) }));
    expect(pcmOf(mono).slice(0, 2)).toEqual([1, 1]);

    const stereo = new Uint8Array(0x8c * 2);
    stereo.set(frame(1, 0), 0);
    stereo.set(frame(2, 0), 0x8c);
    const wav = fsb5ToWav(bank({ codec: 16, channels: 2, samples: 2, data: stereo }));
    expect(new DataView(wav).getUint16(22, true)).toBe(2);
    // nibble 2 scales to 128, then 128 >> 6 = 2. Frames alternate channels.
    expect(pcmOf(wav).slice(0, 4)).toEqual([1, 2, 1, 2]);
  });

  it("uses a frequency chunk for a nonstandard sample rate", () => {
    const data = new Uint8Array(4);
    new DataView(data.buffer).setInt16(0, 7, true);
    const wav = fsb5ToWav(bank({ codec: 2, channels: 1, rateIndex: 0, rate: 18468, samples: 1, data }));
    expect(new DataView(wav).getUint32(24, true)).toBe(18468);
    expect(pcmOf(wav)).toEqual([7]);
  });

  it("rejects an unsupported codec", () => {
    const bytes = bank({ codec: 15, channels: 1, samples: 1, data: new Uint8Array(4) });
    expect(() => fsb5ToWav(bytes)).toThrow("unsupported codec");
  });
});
