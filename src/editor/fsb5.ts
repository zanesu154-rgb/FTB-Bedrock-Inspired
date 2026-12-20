/**
 * FSB5 reader and decoder for the editor preview.
 *
 * Format notes: Reverse Engineering Wiki, "Format: FSB (FMOD sound bank)"
 * (header, packed sample word, extra chunks, codec ids).
 * FADPCM frame layout and the two-tap predictor follow the published algorithm
 * descriptions of Fmod5Sharp (MIT) and vgmstream. This file is an independent
 * implementation and does not copy those sources.
 */

const RATES = [4000, 8000, 11000, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 96000];
const FADPCM_FRAME = 0x8c;
const FADPCM_COEFS = [[0, 0], [60, 0], [122, 60], [115, 52], [98, 55], [0, 0], [0, 0]];

export type FsbSample = {
  name: string;
  channels: number;
  sampleRate: number;
  samples: number;
  data: Uint8Array;
};

export type FsbBank = {
  version: number;
  codec: number;
  samples: FsbSample[];
};

function u32(view: DataView, offset: number) {
  return view.getUint32(offset, true);
}

function i16(view: DataView, offset: number) {
  return view.getInt16(offset, true);
}

export function parseFsb5(bytes: ArrayBuffer): FsbBank {
  const view = new DataView(bytes);
  if (bytes.byteLength < 60 || String.fromCharCode(...new Uint8Array(bytes, 0, 4)) !== "FSB5") throw Error("invalid FSB5");
  const version = u32(view, 4);
  if (version !== 0 && version !== 1) throw Error("unsupported FSB5 version");
  const sampleCount = u32(view, 8);
  const headerBytes = u32(view, 12);
  const nameBytes = u32(view, 16);
  const dataBytes = u32(view, 20);
  const codec = u32(view, 24);
  const headerSize = version === 0 ? 64 : 60;
  const headerEnd = headerSize + headerBytes;
  const dataStart = headerEnd + nameBytes;
  if (dataStart + dataBytes > bytes.byteLength) throw Error("truncated FSB5");

  const headers: { channels: number; sampleRate: number; offset: number; samples: number }[] = [];
  let cursor = headerSize;
  for (let index = 0; index < sampleCount; index++) {
    if (cursor + 8 > headerEnd) throw Error("truncated FSB5 sample header");
    const packed = view.getBigUint64(cursor, true);
    cursor += 8;
    let channels = [1, 2, 6, 8][Number((packed >> 5n) & 3n)];
    const rateIndex = Number((packed >> 1n) & 15n);
    let sampleRate = RATES[rateIndex] ?? 0;
    const offset = Number((packed >> 7n) & 0x7ffffffn) * 32;
    const samples = Number((packed >> 34n) & 0x3fffffffn);
    let more = (packed & 1n) === 1n;
    while (more) {
      if (cursor + 4 > headerEnd) throw Error("truncated FSB5 sample header");
      const chunk = u32(view, cursor);
      cursor += 4;
      const size = (chunk >> 1) & 0xffffff;
      const type = chunk >>> 25;
      more = (chunk & 1) === 1;
      if (cursor + size > headerEnd) throw Error("truncated FSB5 sample header");
      if (type === 1 && size >= 1) channels = view.getUint8(cursor);
      if (type === 2 && size >= 4) sampleRate = view.getInt32(cursor, true);
      cursor += size;
    }
    if (!channels || sampleRate <= 0) throw Error("incomplete FSB5 sample");
    headers.push({ channels, sampleRate, offset, samples });
  }

  const names: string[] = [];
  if (nameBytes) {
    for (let index = 0; index < sampleCount; index++) {
      const start = dataStart - nameBytes + u32(view, headerEnd + index * 4);
      let end = start;
      while (end < dataStart + dataBytes && view.getUint8(end)) end++;
      names.push(new TextDecoder().decode(new Uint8Array(bytes, start, end - start)));
    }
  }

  const samples = headers.map((header, index) => {
    const next = headers[index + 1]?.offset ?? dataBytes;
    return {
      name: names[index] ?? "",
      channels: header.channels,
      sampleRate: header.sampleRate,
      samples: header.samples,
      data: new Uint8Array(bytes, dataStart + header.offset, Math.max(0, next - header.offset)),
    };
  });
  return { version, codec, samples };
}

function clamp(value: number) {
  return Math.max(-32768, Math.min(32767, value));
}

function decodeFadpcm(data: Uint8Array, channels: number, sampleCount: number) {
  const frames = Math.ceil(sampleCount / 256);
  if (data.byteLength < frames * channels * FADPCM_FRAME) throw Error("truncated FADPCM");
  const pcm = new Int16Array(sampleCount * channels);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const base = (frame * channels + channel) * FADPCM_FRAME;
      const coefs = u32(view, base);
      const shifts = u32(view, base + 4);
      let hist1 = i16(view, base + 8);
      let hist2 = i16(view, base + 10);
      for (let sub = 0; sub < 8; sub++) {
        const [c1, c2] = FADPCM_COEFS[((coefs >>> (sub * 4)) & 15) % 7];
        const shift = 22 - ((shifts >>> (sub * 4)) & 15);
        for (let word = 0; word < 4; word++) {
          const packed = u32(view, base + 12 + sub * 16 + word * 4);
          for (let nibble = 0; nibble < 8; nibble++) {
            const sampleIndex = frame * 256 + sub * 32 + word * 8 + nibble;
            const scaled = (((packed >>> (nibble * 4)) & 15) << 28) >> shift;
            const value = clamp((scaled - hist2 * c2 + hist1 * c1) >> 6);
            if (sampleIndex < sampleCount) pcm[sampleIndex * channels + channel] = value;
            hist2 = hist1;
            hist1 = value;
          }
        }
      }
    }
  }
  return pcm;
}

function decodePcm(data: Uint8Array, codec: number, channels: number, sampleCount: number) {
  const width = codec === 1 ? 1 : codec === 2 ? 2 : 4;
  if (data.byteLength < sampleCount * channels * width) throw Error("truncated PCM");
  const pcm = new Int16Array(sampleCount * channels);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let index = 0; index < pcm.length; index++) {
    if (codec === 1) pcm[index] = view.getInt8(index) << 8;
    else if (codec === 2) pcm[index] = view.getInt16(index * 2, true);
    else pcm[index] = view.getInt32(index * 4, true) >> 16;
  }
  return pcm;
}

function wavBytes(pcm: Int16Array, channels: number, sampleRate: number) {
  const bytes = new ArrayBuffer(44 + pcm.byteLength);
  const view = new DataView(bytes);
  const write = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  new Int16Array(bytes, 44).set(pcm);
  return bytes;
}

/** Decode the first subsound of an FSB5 bank into a 16-bit WAV buffer. */
export function fsb5ToWav(bytes: ArrayBuffer) {
  const bank = parseFsb5(bytes);
  const sample = bank.samples[0];
  if (!sample) throw Error("empty FSB5");
  let pcm: Int16Array;
  if (bank.codec === 16) pcm = decodeFadpcm(sample.data, sample.channels, sample.samples);
  else if (bank.codec === 1 || bank.codec === 2 || bank.codec === 4) pcm = decodePcm(sample.data, bank.codec, sample.channels, sample.samples);
  else throw Error("unsupported codec");
  return wavBytes(pcm, sample.channels, sample.sampleRate);
}
