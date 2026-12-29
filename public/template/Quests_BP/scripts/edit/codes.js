import { world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { bookPrint, packId, packName, packWords } from "../generated/edit.js";
import { deflate } from "./deflate.js";
import { digitRoom, qrCode, SIZE } from "./qr.js";
import { editOf } from "./store.js";

// All changes of the world as QR codes. docs/spec/ingame-editor.md §4.4 and §5; src/store/editCodes.ts reads them.
export const CODE_LINK = "https://beatthebedrock.com/#edit=";
const FORMAT = 1, HEAD = 7, MOST = 255;
const BROUGHT = "tzgq:eq";
/** Font page of the pack: a character is a byte, drawn as 4 × 2 modules. */
const GLYPHS = 0xed00;

function utf8(text) {
  const out = [];
  for (const char of text) {
    const code = char.codePointAt(0);
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(192 | code >> 6, 128 | code & 63);
    else if (code < 0x10000) out.push(224 | code >> 12, 128 | code >> 6 & 63, 128 | code & 63);
    else out.push(240 | code >> 18, 128 | code >> 12 & 63, 128 | code >> 6 & 63, 128 | code & 63);
  }
  return Uint8Array.from(out);
}

function crc(bytes) {
  let value = -1;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0);
  }
  return ~value >>> 0;
}

/** Six bytes are fifteen digits; fewer bytes at the end are as many digits as they need. */
const TAIL = [0, 3, 5, 8, 10, 13];
function digitsOf(bytes) {
  let text = "";
  for (let at = 0; at < bytes.length; at += 6) {
    const part = bytes.subarray(at, at + 6);
    text += String(part.reduce((sum, byte) => sum * 256 + byte, 0)).padStart(TAIL[part.length] ?? 15, "0");
  }
  return text;
}
function byteRoom() {
  const digits = digitRoom(CODE_LINK), rest = digits % 15;
  return Math.floor(digits / 15) * 6 + TAIL.findLastIndex(count => count <= rest);
}

/** Every changed quest as [name, stored change]. */
function changes() {
  return [...campaigns.values()].flatMap(campaign => campaign.quests.filter(quest => editOf(quest)).map(quest => [campaign.id + "/" + quest.id, editOf(quest)]));
}
const markOf = patch => crc(utf8(JSON.stringify(patch))).toString(36);

function broughtMarks() {
  try {
    const saved = JSON.parse(world.getDynamicProperty(BROUGHT));
    // Another pack may already hold some of it, or none.
    if (saved.build === bookPrint) return saved.quests ?? {};
  } catch { /* Nothing was taken yet. */ }
  return {};
}

/** The changes to show; `fresh` leaves out those that were shown before and stayed the same. */
export function changesToBring(fresh) {
  const marks = fresh ? broughtMarks() : {};
  return changes().filter(([name, patch]) => marks[name] !== markOf(patch));
}

/** Once the last code was on the screen, everything shown counts as brought back. */
export function markBrought(list) {
  const marks = broughtMarks();
  for (const [name, patch] of list) marks[name] = markOf(patch);
  try {
    world.setDynamicProperty(BROUGHT, JSON.stringify({ build: bookPrint, quests: marks }));
  } catch (error) {
    console.warn(`[TZGQ] Codes: ${error}`);
  }
}

/** The digits of every code, or undefined when there are too many changes even for all of them. */
export function codeDigits(list) {
  const data = deflate(utf8(JSON.stringify({ p: packId, n: packName, e: Object.fromEntries(list) })), utf8(packWords));
  const count = Math.max(1, Math.ceil(data.length / (byteRoom() - HEAD)));
  if (count > MOST) return undefined;
  // Equal parts leave room for more repair data in each.
  const size = Math.ceil(data.length / count), sum = crc(data);
  return Array.from({ length: count }, (_, index) => {
    const part = data.subarray(index * size, (index + 1) * size);
    return digitsOf(Uint8Array.from([FORMAT, index, count, sum >>> 24, sum >>> 16 & 255, sum >>> 8 & 255, sum & 255, ...part]));
  });
}

/** One text for every two rows of modules. */
export function codeRows(digits) {
  const grid = qrCode(CODE_LINK, digits), rows = [];
  for (let row = 0; row < SIZE; row += 2) {
    let text = "§r";
    for (let column = 0; column < SIZE; column += 4) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        const y = row + (bit >> 2), x = column + (bit & 3);
        if (y < SIZE && x < SIZE && grid[y * SIZE + x]) byte |= 1 << bit;
      }
      text += String.fromCharCode(GLYPHS + byte);
    }
    rows.push(text);
  }
  return rows;
}
