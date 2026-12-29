import { deflateSync, strToU8, zipSync, zlibSync } from "fflate";

// Writes the smallest worlds the reader has to understand (src/store/worldFile.ts).
const join = parts => { const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0)); let at = 0; for (const part of parts) { all.set(part, at); at += part.length; } return all; };
const varint = value => { const out = []; do { out.push(value % 128 + (value >= 128 ? 128 : 0)); value = Math.floor(value / 128); } while (value); return Uint8Array.from(out); };
const number = (bytes, value) => { const out = new Uint8Array(bytes), view = new DataView(out.buffer); if (bytes === 8) view.setBigUint64(0, BigInt(value), true); else if (bytes === 4) view.setUint32(0, value, true); else view.setUint16(0, value, true); return out; };
const text = value => { const bytes = strToU8(value); return join([number(2, bytes.length), bytes]); };
const tag = (type, name, body) => join([Uint8Array.of(type), text(name), body]);

export function dynamicProperties(packs) {
  const value = (name, entry) => typeof entry === "string" ? tag(8, name, text(entry)) : typeof entry === "boolean" ? tag(1, name, Uint8Array.of(entry ? 1 : 0)) : tag(6, name, number(8, entry));
  return tag(10, "", join([...Object.entries(packs).map(([uuid, values]) =>
    tag(10, uuid, join([...Object.entries(values).map(([name, entry]) => value(name, entry)), Uint8Array.of(0)]))), Uint8Array.of(0)]));
}

function block(entries) {
  let last = new Uint8Array();
  const parts = entries.map(([key, value]) => {
    let shared = 0;
    while (shared < Math.min(last.length, key.length) && last[shared] === key[shared]) shared++;
    last = key;
    return join([varint(shared), varint(key.length - shared), varint(value.length), key.subarray(shared), value]);
  });
  return join([...parts, number(4, 0), number(4, 1)]);
}

/** One block for every change, as sorted as the changes are. */
export function table(changes, order, compression = 4) {
  const parts = [];
  let at = 0;
  const write = entries => {
    const raw = block(entries), packed = compression === 4 ? deflateSync(raw) : compression === 2 ? zlibSync(raw) : raw;
    const handle = join([varint(at), varint(packed.length)]);
    parts.push(packed, Uint8Array.of(compression), number(4, 0));
    at += packed.length + 5;
    return handle;
  };
  const index = changes.map(([key, value], i) => {
    const full = join([strToU8(key), number(8, BigInt(order + i) * 256n + (value ? 1n : 0n))]);
    return [full, write([[full, value ?? new Uint8Array()]])];
  });
  const meta = write([]), main = write(index);
  const foot = new Uint8Array(48);
  foot.set(join([meta, main]));
  return join([...parts, foot]);
}

export function log(changes, order) {
  let left = join([number(8, order), number(4, changes.length), ...changes.flatMap(([key, value]) =>
    [Uint8Array.of(value ? 1 : 0), varint(key.length), strToU8(key), ...value ? [varint(value.length), value] : []])]);
  const parts = [];
  for (let at = 0, first = true; first || left.length;) {
    const space = 32768 - at % 32768;
    if (space < 7) { parts.push(new Uint8Array(space)); at += space; continue; }
    const piece = left.subarray(0, space - 7);
    left = left.subarray(piece.length);
    parts.push(number(4, 0), number(2, piece.length), Uint8Array.of(first ? left.length ? 2 : 1 : left.length ? 3 : 4), piece);
    at += 7 + piece.length;
    first = false;
  }
  return join(parts);
}

export const world = files => zipSync({ "level.dat": Uint8Array.of(1), ...files });
