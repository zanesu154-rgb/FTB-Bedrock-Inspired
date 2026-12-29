import { inflateSync, strFromU8, strToU8 } from "fflate";
import { PACK_WORDS } from "../export/ingameEditing";
import { EDIT_PREFIX } from "./gameEdits";
import type { WorldPack } from "./worldFile";

/** The QR codes of changes made in the game (docs/spec/ingame-editor.md §5). Mirrors edit/codes.js. */
const FORMAT = 1, HEAD = 7;
const LINK = /^https:\/\/[^/?#]+\/(?:\?[^#]*)?#edit=(\d+)$/;
/** Far more than a world can hold, and little enough for a phone. */
const UNPACKED_LIMIT = 16 * 1024 * 1024;

export type CodePart = { set: string; index: number; count: number; data: Uint8Array };

/** Six bytes are fifteen digits; fewer bytes at the end are as many digits as they need. */
const TAIL = [0, 3, 5, 8, 10, 13];
function bytesOf(digits: string) {
  const rest = TAIL.indexOf(digits.length % 15);
  if (rest < 0) return undefined;
  const out = new Uint8Array(Math.floor(digits.length / 15) * 6 + rest);
  for (let at = 0, byte = 0; at < digits.length; at += 15, byte += 6) {
    let value = Number(digits.slice(at, at + 15));
    const size = Math.min(6, out.length - byte);
    if (value >= 256 ** size) return undefined;
    for (let i = size - 1; i >= 0; i--) { out[byte + i] = value % 256; value = Math.floor(value / 256); }
  }
  return out;
}

/** One code: the address in it, or only the digits after `#edit=`. */
export function readCode(text: string): CodePart | undefined {
  const bytes = bytesOf(LINK.exec(text)?.[1] ?? (/^\d+$/.test(text) ? text : ""));
  if (!bytes || bytes.length <= HEAD) return undefined;
  const [format, index, count] = bytes;
  if (format !== FORMAT || index >= count) return undefined;
  return { set: [...bytes.subarray(3, HEAD)].map(byte => byte.toString(16).padStart(2, "0")).join(""), index, count, data: bytes.slice(HEAD) };
}

function crc(bytes: Uint8Array) {
  let value = -1;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0);
  }
  return (~value >>> 0).toString(16).padStart(8, "0");
}

function unpack(parts: CodePart[]): WorldPack | undefined {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.data.length, 0));
  let at = 0;
  for (const part of parts) { all.set(part.data, at); at += part.data.length; }
  if (crc(all) !== parts[0].set) return undefined;
  try {
    const text = strFromU8(inflateSync(all, { dictionary: strToU8(PACK_WORDS), out: new Uint8Array(UNPACKED_LIMIT) }));
    const { p, n, e } = JSON.parse(text) as { p?: unknown; n?: unknown; e?: Record<string, unknown> };
    if (typeof p !== "string" || !e || typeof e !== "object") return undefined;
    return { uuid: p, name: typeof n === "string" ? n : "",
      values: new Map(Object.entries(e).map(([name, patch]) => [EDIT_PREFIX + name.replace("/", ":"), JSON.stringify(patch)])) };
  } catch { return undefined; }
}

export type CodeSet = { set: string; count: number; missing: number[]; pack?: WorldPack; broken?: boolean };

/** The codes that belong together, in the order in which their sets were first seen. */
export function joinCodes(parts: readonly CodePart[]): CodeSet[] {
  const sets = new Map<string, Map<number, CodePart>>();
  for (const part of parts) {
    const key = part.set + ":" + part.count;
    if (!sets.has(key)) sets.set(key, new Map());
    sets.get(key)!.set(part.index, part);
  }
  return [...sets.values()].map(found => {
    const { set, count } = found.values().next().value!;
    const missing = Array.from({ length: count }, (_, index) => index).filter(index => !found.has(index)).map(index => index + 1);
    if (missing.length) return { set, count, missing };
    const pack = unpack([...found.values()].sort((left, right) => left.index - right.index));
    return pack ? { set, count, missing, pack } : { set, count, missing, broken: true };
  });
}

/** All complete sets of one pack: codes with only the new changes continue earlier ones. */
export function packOfCodes(sets: readonly CodeSet[], uuid: string | undefined): WorldPack | undefined {
  const packs = sets.flatMap(({ pack }) => pack ?? []);
  const main = packs.find(pack => pack.uuid.toLowerCase() === uuid?.toLowerCase()) ?? packs.at(-1);
  return main && { ...main, values: new Map(packs.filter(pack => pack.uuid === main.uuid).flatMap(pack => [...pack.values])) };
}

/* ---- codes that another device opened as a link: every code is a page load of its own ---- */
const STORE = "tzgq.editCodes", KEEP = 24 * 60 * 60 * 1000, MOST = 255;

/** Keeps the code of the address with those opened before, and returns all of them. */
export function rememberCode(digits: string, now = Date.now()): string[] {
  let known: { digits: string; at: number }[] = [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    if (Array.isArray(saved)) known = saved.filter(entry => typeof entry?.digits === "string" && now - entry.at < KEEP);
  } catch { /* Damaged or private: only this code counts. */ }
  known = [...known.filter(entry => entry.digits !== digits), { digits, at: now }].slice(-MOST);
  try { localStorage.setItem(STORE, JSON.stringify(known)); } catch { /* Still shown once. */ }
  return known.map(entry => entry.digits);
}
export function forgetCodes() {
  try { localStorage.removeItem(STORE); } catch { /* Nothing was kept. */ }
}
