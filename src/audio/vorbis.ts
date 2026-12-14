import { uiText } from "../i18n/messages";
import { soundLimit } from "../schema/sounds";

// Ogg uses the non-reflected CRC-32 polynomial, with no initial/final xor.
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let crc = i << 24;
  for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ (crc < 0 ? 0x04c11db7 : 0);
  return crc;
});

function pageCrc(bytes: Uint8Array, start: number, end: number) {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const byte = i >= start + 22 && i < start + 26 ? 0 : bytes[i];
    crc = (crc << 8) ^ crcTable[(crc >>> 24) ^ byte];
  }
  return crc >>> 0;
}

function check(valid: boolean): asserts valid {
  if (!valid) throw new Error("Invalid Vorbis stream");
}

function checkComment(packet: DataView) {
  // Vendor string, comment count, length-prefixed comments, framing bit.
  let pos = 7;
  const length = () => {
    const n = packet.getUint32(pos, true);
    pos += 4;
    return n;
  };
  const skip = () => {
    const size = length();
    pos += size;
    check(pos < packet.byteLength);
  };
  skip();
  for (let left = length(); left > 0; left--) skip();
  check((packet.getUint8(pos) & 1) === 1);
}

// A sound is one complete logical Vorbis stream. A decoder may silently
// conceal corrupt pages or stop at a truncated tail, so verify framing first.
function parse(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const serial = view.getUint32(14, true);
  const packet = new Uint8Array(bytes.length);
  let size = 0, packets = 0, sequence = 0;
  let rate = 0, maxBlock = 0, samples = 0;
  for (let start = 0; start < bytes.length; sequence++) {
    check(view.getUint32(start) === 0x4f676753 && bytes[start + 4] === 0); // OggS
    check(view.getUint32(start + 14, true) === serial && view.getUint32(start + 18, true) === sequence);
    const flags = bytes[start + 5];
    check(Boolean(flags & 1) === (size > 0));
    const count = view.getUint8(start + 26);
    const table = start + 27;
    let pos = table + count;
    check(count > 0 && pos <= bytes.length);
    const before = packets;
    for (let i = 0; i < count; i++) {
      const length = bytes[table + i];
      check(pos + length <= bytes.length);
      packet.set(bytes.subarray(pos, pos + length), size);
      size += length;
      pos += length;
      if (length === 255) continue; // Packet may span multiple pages.
      check(size > 0);
      if (packets < 3) {
        const header = new DataView(packet.buffer, 0, size);
        check(packet[0] === [1, 3, 5][packets] && header.getUint32(1) === 0x766f7262 && header.getUint16(5) === 0x6973); // vorbis
        if (!packets) {
          check(size === 30 && count === 1 && header.getUint32(7, true) === 0 && packet[11] > 0);
          rate = header.getUint32(12, true);
          const small = packet[28] & 15, large = packet[28] >>> 4;
          check(rate > 0 && small >= 6 && large >= small && large <= 13 && packet[29] === 1);
          maxBlock = 1 << large;
        } else if (packets === 1) checkComment(header);
        else check(header.getUint16(8) === 0x4243 && packet[10] === 0x56); // First codebook sync.
      } else check((packet[0] & 1) === 0);
      packets++;
      size = 0;
    }
    const expected = (start === 0 ? 2 : 0) | (pos === bytes.length ? 4 : 0);
    check((flags & ~1) === expected);
    check(view.getUint32(start + 22, true) === pageCrc(bytes, start, pos));
    const granule = Number(view.getBigInt64(start + 6, true));
    if (packets === before) check(granule === -1);
    else {
      check(granule >= samples && granule <= Math.max(0, packets - 3) * maxBlock / 2);
      samples = granule;
    }
    start = pos;
  }
  check(size === 0 && samples > 0 && packets > 3);
  return { duration: samples / rate, tolerance: maxBlock / rate };
}

export async function inspectSound(bytes: Uint8Array, name: string): Promise<{ id: string; duration: number }> {
  const invalid = () => new Error(uiText("error.sound.invalid", { name }));
  if (bytes.length > soundLimit) {
    throw new Error(uiText("error.sound.tooLarge", { name, excess: bytes.length - soundLimit }));
  }
  if (!/\.ogg$/i.test(name) || !bytes.length) throw invalid();
  const copy = new Uint8Array(bytes);
  let info;
  try {
    info = parse(copy);
  } catch {
    throw invalid();
  }
  if (typeof window !== "undefined") {
    const unsupported = () => new Error(uiText("error.sound.unsupported", { name }));
    if (typeof OfflineAudioContext === "undefined") throw unsupported();
    try {
      // decodeAudioData detaches its input. Never transfer the project blob.
      const decoded = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(copy.slice().buffer);
      check(Number.isFinite(decoded.duration) && decoded.duration > 0 &&
        Math.abs(info.duration - decoded.duration) <= info.tolerance + 1 / decoded.sampleRate);
    } catch (error) {
      if ((error instanceof DOMException && error.name === "NotSupportedError") ||
          (typeof Audio !== "undefined" && !new Audio().canPlayType('audio/ogg; codecs="vorbis"'))) {
        throw unsupported();
      }
      throw invalid();
    }
  }
  const hash = await crypto.subtle.digest("SHA-256", copy);
  const id = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  return { id, duration: info.duration };
}
