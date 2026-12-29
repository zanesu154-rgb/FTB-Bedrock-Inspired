// QR codes of one size: version 21, 101 × 101 modules (ISO/IEC 18004). docs/spec/ingame-editor.md §5
export const SIZE = 101;
const ALIGN = [6, 28, 50, 72, 94];
const VERSION_BITS = 0x15683;
/** From strong to weak: the bits that name the level, check bytes per block, blocks and data bytes per block. */
const LEVELS = [
  { name: 2, check: 30, blocks: [[19, 16], [6, 17]] },
  { name: 3, check: 28, blocks: [[17, 22], [6, 23]] },
  { name: 0, check: 26, blocks: [[17, 42]] },
  { name: 1, check: 28, blocks: [[4, 116], [4, 117]] },
];
const room = level => level.blocks.reduce((sum, [count, size]) => sum + count * size, 0) * 8;
/** A text segment and a segment of digits need 36 bits besides their content. */
const digitBits = count => Math.floor(count / 3) * 10 + [0, 4, 7][count % 3];
const needed = (text, digits) => 36 + text.length * 8 + digitBits(digits);
/** How many digits fit after the text at the weakest level. */
export function digitRoom(text) {
  let count = 0;
  while (needed(text, count + 1) <= room(LEVELS[3])) count++;
  return count;
}

const POWERS = new Uint8Array(512), LOGS = new Uint8Array(256);
for (let i = 0, value = 1; i < 255; i++) { POWERS[i] = POWERS[i + 255] = value; LOGS[value] = i; value = value << 1 ^ (value & 128 ? 0x11d : 0); }
const times = (left, right) => left && right ? POWERS[LOGS[left] + LOGS[right]] : 0;

function checks(data, count) {
  let factors = [1];
  for (let i = 0; i < count; i++) {
    const next = [...factors, 0];
    factors.forEach((factor, at) => { next[at + 1] ^= times(factor, POWERS[i]); });
    factors = next;
  }
  const rest = new Uint8Array(count);
  for (const byte of data) {
    const lead = byte ^ rest[0];
    rest.copyWithin(0, 1);
    rest[count - 1] = 0;
    if (lead) for (let at = 0; at < count; at++) rest[at] ^= times(factors[at + 1], lead);
  }
  return rest;
}

function content(text, digits, level) {
  const bytes = new Uint8Array(room(level) / 8);
  let at = 0;
  const put = (value, bits) => { while (bits-- > 0) { if (value >> bits & 1) bytes[at >> 3] |= 128 >> (at & 7); at++; } };
  put(4, 4);
  put(text.length, 16);
  for (let i = 0; i < text.length; i++) put(text.charCodeAt(i), 8);
  put(1, 4);
  put(digits.length, 12);
  for (let i = 0; i < digits.length; i += 3) { const part = digits.slice(i, i + 3); put(Number(part), [0, 4, 7, 10][part.length]); }
  // Four zero bits end the content, as far as they fit; then the rest is filled in.
  at = Math.min(at + 4, bytes.length * 8);
  for (let byte = at + 7 >> 3, turn = 0; byte < bytes.length; byte++, turn ^= 1) bytes[byte] = turn ? 0x11 : 0xec;
  return bytes;
}

/** Blocks take turns, so that a stain never destroys one of them. */
function mixed(data, level) {
  const parts = [];
  let at = 0;
  for (const [count, size] of level.blocks) for (let i = 0; i < count; i++) { const block = data.subarray(at, at += size); parts.push([block, checks(block, level.check)]); }
  const out = [];
  for (const kind of [0, 1]) for (let i = 0; i < Math.max(...parts.map(part => part[kind].length)); i++) for (const part of parts) if (i < part[kind].length) out.push(part[kind][i]);
  return out;
}

let fixed;
/** The parts that are the same in every code: 0 or 1, and 2 where data goes. */
function frame() {
  if (fixed) return fixed;
  const grid = new Uint8Array(SIZE * SIZE).fill(2);
  const set = (row, column, dark) => { if (row >= 0 && column >= 0 && row < SIZE && column < SIZE) grid[row * SIZE + column] = dark ? 1 : 0; };
  for (const [row, column] of [[3, 3], [3, SIZE - 4], [SIZE - 4, 3]]) {
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const ring = Math.max(Math.abs(x), Math.abs(y)); set(row + y, column + x, ring !== 2 && ring !== 4); }
  }
  for (const row of ALIGN) for (const column of ALIGN) {
    if (row === 6 && column === 6 || row === 6 && column === 94 || row === 94 && column === 6) continue;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(row + y, column + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  for (let i = 8; i < SIZE - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (let i = 0; i < 18; i++) {
    const near = Math.floor(i / 3), far = SIZE - 11 + i % 3, dark = VERSION_BITS >> i & 1;
    set(near, far, dark);
    set(far, near, dark);
  }
  fixed = grid;
  return grid;
}

/** Where the 15 bits that name level and mask go, twice. */
const FORMAT = Array.from({ length: 15 }, (_, i) => [
  i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i],
  i < 8 ? [8, SIZE - 1 - i] : [SIZE - 15 + i, 8],
]);
function formatBits(level) {
  // The mask is always the first one: digits of packed data look like noise anyway.
  const value = level.name << 3;
  let rest = value << 10;
  for (let bit = 14; bit >= 10; bit--) if (rest >> bit & 1) rest ^= 0x537 << bit - 10;
  return (value << 10 | rest) ^ 0x5412;
}

/** The modules of a code with the strongest level that has room: 1 is dark. The digits must fit. */
export function qrCode(text, digits) {
  const level = LEVELS.find(entry => needed(text, digits.length) <= room(entry));
  const bytes = mixed(content(text, digits, level), level);
  const grid = Uint8Array.from(frame());
  const format = formatBits(level);
  FORMAT.forEach(places => places.forEach(([row, column]) => { grid[row * SIZE + column] = 3; }));
  grid[(SIZE - 8) * SIZE + 8] = 3;
  let at = 0;
  for (let right = SIZE - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let step = 0; step < SIZE; step++) {
      const row = up ? SIZE - 1 - step : step;
      for (const column of [right, right - 1]) {
        const place = row * SIZE + column;
        if (grid[place] !== 2) continue;
        const bit = at < bytes.length * 8 ? bytes[at >> 3] >> 7 - (at & 7) & 1 : 0;
        at++;
        grid[place] = bit ^ ((row + column) % 2 === 0 ? 1 : 0);
      }
    }
  }
  FORMAT.forEach((places, i) => places.forEach(([row, column]) => { grid[row * SIZE + column] = format >> i & 1; }));
  grid[(SIZE - 8) * SIZE + 8] = 1;
  return grid;
}
