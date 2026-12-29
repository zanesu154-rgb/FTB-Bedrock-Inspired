import { inflateSync, strFromU8, unzipSync, unzlibSync } from "fflate";
import { PACK_BACKUP_LIMIT } from "./packBackup";

/**
 * Reads what quest packs keep in an exported world (.mcworld): their dynamic properties. A world is a zip with a
 * LevelDB database, and all packs share one of its keys. Written from the public descriptions of the formats.
 */
const KEY = "DynamicProperties";
const latin = (bytes: Uint8Array) => strFromU8(bytes, true);

type Cursor = { at: number };
function varint(bytes: Uint8Array, cursor: Cursor) {
  let result = 0, factor = 1, byte: number;
  do {
    if (cursor.at >= bytes.length) throw Error("world.damaged");
    byte = bytes[cursor.at++];
    result += (byte & 127) * factor;
    factor *= 128;
  } while (byte & 128);
  return result;
}
function take(bytes: Uint8Array, cursor: Cursor, length: number) {
  if (cursor.at + length > bytes.length) throw Error("world.damaged");
  return bytes.subarray(cursor.at, cursor.at += length);
}
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
function concat(parts: Uint8Array[]) {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

function block(file: Uint8Array, at: number, size: number) {
  if (at + size >= file.length) throw Error("world.damaged");
  const raw = file.subarray(at, at + size), kind = file[at + size];
  if (kind === 0) return raw;
  if (kind === 2) return unzlibSync(raw);
  if (kind === 4) return inflateSync(raw);
  throw Error("world.damaged");
}

/** The entries of a table block. Keys share their beginning with the key before. */
function* entries(data: Uint8Array): Generator<[Uint8Array, Uint8Array]> {
  const end = data.length - 4 - 4 * viewOf(data).getUint32(data.length - 4, true);
  const cursor = { at: 0 };
  let key = new Uint8Array();
  while (cursor.at < end) {
    const shared = varint(data, cursor), own = varint(data, cursor), length = varint(data, cursor);
    key = concat([key.subarray(0, shared), take(data, cursor, own)]);
    yield [key, take(data, cursor, length)];
  }
}

/** The newest value of the one key, over all files of a database. */
class Newest {
  private order = -1n;
  value?: Uint8Array;
  private put(order: bigint, kept: boolean, value?: Uint8Array) {
    if (order < this.order) return;
    this.order = order;
    this.value = kept ? value?.slice() : undefined;
  }

  table(file: Uint8Array) {
    if (file.length < 48) throw Error("world.damaged");
    const foot = { at: file.length - 48 };
    varint(file, foot); varint(file, foot);
    for (const [last, handle] of entries(block(file, varint(file, foot), varint(file, foot)))) {
      // The index names a key at or after the end of every block, so most of the world is never unpacked.
      const name = latin(last.subarray(0, -8));
      if (name < KEY) continue;
      const cursor = { at: 0 };
      for (const [key, value] of entries(block(file, varint(handle, cursor), varint(handle, cursor)))) {
        if (key.length !== KEY.length + 8 || latin(key.subarray(0, -8)) !== KEY) continue;
        const tag = viewOf(key).getBigUint64(key.length - 8, true);
        this.put(tag >> 8n, (tag & 255n) === 1n, value);
      }
      if (name > KEY) return;
    }
  }

  log(file: Uint8Array) {
    let parts: Uint8Array[] = [];
    for (let at = 0; at + 7 <= file.length;) {
      const left = 32768 - at % 32768;
      const length = left < 7 ? 0 : file[at + 4] | file[at + 5] << 8, kind = left < 7 ? 0 : file[at + 6];
      if (!kind && !length) { at += left; continue; }
      // The game may have been closed while it wrote the last record.
      if (at + 7 + length > file.length) return;
      const data = file.subarray(at + 7, at + 7 + length);
      at += 7 + length;
      if (kind === 1 || kind === 2) parts = [];
      parts.push(data);
      if (kind === 1 || kind === 4) { this.batch(concat(parts)); parts = []; }
    }
  }

  private batch(data: Uint8Array) {
    if (data.length < 12) return;
    let order = viewOf(data).getBigUint64(0, true);
    const cursor = { at: 12 };
    while (cursor.at < data.length) {
      const kept = data[cursor.at++] === 1;
      const key = take(data, cursor, varint(data, cursor));
      const value = kept ? take(data, cursor, varint(data, cursor)) : undefined;
      if (key.length === KEY.length && latin(key) === KEY) this.put(order, kept, value);
      order++;
    }
  }
}

/** Strings by pack UUID and property name, out of the little-endian NBT the game writes. */
function properties(data: Uint8Array) {
  const view = viewOf(data), cursor = { at: 0 }, found = new Map<string, Map<string, string>>();
  const text = () => {
    const length = view.getUint16(cursor.at, true);
    cursor.at += 2;
    return strFromU8(take(data, cursor, length));
  };
  const size = () => { const length = view.getInt32(cursor.at, true); cursor.at += 4; return Math.max(0, length); };
  function value(tag: number, path: string[]): void {
    if (path.length > 64) throw Error("world.damaged");
    if (tag === 10) {
      for (let inner; (inner = data[cursor.at++]);) value(inner, [...path, text()]);
      if (cursor.at > data.length) throw Error("world.damaged");
    } else if (tag === 9) {
      const inner = data[cursor.at++];
      for (let left = size(); left > 0; left--) value(inner, [...path, ""]);
    } else if (tag === 8) {
      const string = text();
      if (path.length === 2) {
        if (!found.has(path[0])) found.set(path[0], new Map());
        found.get(path[0])!.set(path[1], string);
      }
    } else {
      const length = [0, 1, 2, 4, 8, 4, 8][tag];
      if (length) take(data, cursor, length);
      else if (tag === 7 || tag === 11 || tag === 12) take(data, cursor, size() * { 7: 1, 11: 4, 12: 8 }[tag]);
      else throw Error("world.damaged");
    }
  }
  const root = data[cursor.at++];
  text();
  value(root, []);
  return found;
}

export type WorldPack = {
  uuid: string;
  name: string;
  /** Property name -> value, only those that begin with `prefix`. */
  values: Map<string, string>;
  /** The project backup of the pack in the world (docs/spec/pack-backup.md). */
  backup?: string;
};

/** The packs that keep something in the world. Throws `world.kind` for other files and `world.damaged` for broken ones. */
export function readWorld(bytes: Uint8Array, prefix: string): WorldPack[] {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw Error("world.kind");
  const tables: string[] = [], logs: string[] = [], packs: string[] = [];
  let level = false;
  const unpack = (wanted: (name: string) => boolean) => unzipSync(bytes, { filter: ({ name }) => wanted(name) });
  try {
    unpack(name => {
      if (/(?:^|\/)level\.dat$/.test(name)) level = true;
      if (/(?:^|\/)db\/[^/]+\.(?:ldb|sst)$/.test(name)) tables.push(name);
      if (/(?:^|\/)db\/[^/]+\.log$/.test(name)) logs.push(name);
      if (/(?:^|\/)behavior_packs\/[^/]+\/manifest\.json$/.test(name)) packs.push(name);
      return false;
    });
  } catch { throw Error("world.damaged"); }
  if (!level || !tables.length && !logs.length) throw Error("world.kind");
  const newest = new Newest();
  let stored: ReturnType<typeof properties>;
  try {
    // One file at a time: worlds can be large.
    const one = (name: string) => unpack(other => other === name)[name];
    for (const name of tables) newest.table(one(name));
    for (const name of logs) newest.log(one(name));
    stored = newest.value ? properties(newest.value) : new Map();
  } catch { throw Error("world.damaged"); }

  const result = [...stored].map(([uuid, all]): WorldPack => ({ uuid, name: "", values: new Map([...all].filter(([name]) => name.startsWith(prefix))) }))
    .filter(pack => pack.values.size);
  for (const [name, file] of Object.entries(unpack(name => packs.includes(name)))) {
    let header: { uuid?: string; name?: string } | undefined;
    try { header = JSON.parse(strFromU8(file)).header; } catch { continue; }
    const pack = result.find(entry => entry.uuid.toLowerCase() === header?.uuid?.toLowerCase());
    if (!pack) continue;
    pack.name = String(header!.name ?? "");
    const backup = name.replace(/manifest\.json$/, "btb_project.json");
    const text = unzipSync(bytes, { filter: entry => entry.name === backup && entry.originalSize <= PACK_BACKUP_LIMIT })[backup];
    if (text) pack.backup = strFromU8(text);
  }
  return result;
}
