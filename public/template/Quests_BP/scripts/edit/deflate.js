// Raw deflate for the codes of docs/spec/ingame-editor.md §5: one block with codes of its own. The game has no
// compression, and the web editor unpacks this with its usual library.
const LENGTHS = [], DISTANCES = [];
for (let code = 0, base = 3; code < 28; code++) { const extra = code < 8 ? 0 : (code >> 2) - 1; LENGTHS.push([base, extra]); base += 1 << extra; }
LENGTHS.push([258, 0]);
for (let code = 0, base = 1; code < 30; code++) { const extra = code < 4 ? 0 : (code >> 1) - 1; DISTANCES.push([base, extra]); base += 1 << extra; }
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const WINDOW = 32768, TRIES = 48;

function find(table, value) {
  let low = 0, high = table.length - 1;
  while (low < high) {
    const middle = low + high + 1 >> 1;
    if (table[middle][0] <= value) low = middle; else high = middle - 1;
  }
  return low;
}

/** Repeats as [length, distance], everything else as single bytes. */
function repeats(data, start) {
  const heads = new Map(), before = new Int32Array(data.length).fill(-1), out = [];
  const add = at => {
    if (at + 2 >= data.length) return;
    const key = data[at] << 16 | data[at + 1] << 8 | data[at + 2];
    before[at] = heads.get(key) ?? -1;
    heads.set(key, at);
  };
  const best = at => {
    let length = 0, distance = 0;
    if (at + 2 >= data.length) return [0, 0];
    let from = heads.get(data[at] << 16 | data[at + 1] << 8 | data[at + 2]) ?? -1;
    for (let tries = 0; tries < TRIES && from >= 0 && at - from <= WINDOW; tries++, from = before[from]) {
      let same = 3;
      while (same < 258 && at + same < data.length && data[from + same] === data[at + same]) same++;
      if (same > length) { length = same; distance = at - from; }
    }
    return [length, distance];
  };
  for (let at = 0; at < start; at++) add(at);
  for (let at = start; at < data.length;) {
    const [length, distance] = best(at);
    add(at);
    // A longer repeat may begin one byte later.
    if (length < 3 || length < 32 && best(at + 1)[0] > length) { out.push(data[at++]); continue; }
    out.push([length, distance]);
    for (let end = at++ + length; at < end; at++) add(at);
  }
  return out;
}

/** Code lengths of at most `limit` bits. Rare symbols count as more frequent until the tree is flat enough. */
function lengthsOf(counts, limit) {
  for (let least = 1; ; least *= 2) {
    const nodes = counts.map((count, symbol) => ({ count: count && Math.max(count, least), symbol })).filter(node => node.count);
    const lengths = counts.map(() => 0);
    if (nodes.length < 2) {
      // A tree needs two leaves.
      lengths[nodes[0]?.symbol ?? 0] = 1;
      lengths[nodes[0]?.symbol ? 0 : 1] = 1;
      return lengths;
    }
    nodes.sort((left, right) => left.count - right.count || left.symbol - right.symbol);
    const joined = [];
    let leaf = 0, pair = 0;
    const next = () => pair >= joined.length || leaf < nodes.length && nodes[leaf].count <= joined[pair].count ? nodes[leaf++] : joined[pair++];
    while (nodes.length - leaf + joined.length - pair > 1) { const left = next(), right = next(); joined.push({ count: left.count + right.count, left, right }); }
    let deepest = 0;
    const walk = (node, depth) => {
      if (node.left) { walk(node.left, depth + 1); walk(node.right, depth + 1); return; }
      lengths[node.symbol] = depth;
      deepest = Math.max(deepest, depth);
    };
    walk(joined[joined.length - 1], 0);
    if (deepest <= limit) return lengths;
  }
}

function codesOf(lengths) {
  const next = new Array(17).fill(0), codes = lengths.map(() => 0);
  for (let bits = 1, code = 0; bits < 16; bits++) next[bits + 1] = code = code + lengths.filter(length => length === bits).length << 1;
  lengths.forEach((length, symbol) => {
    // The first bit of a code comes first, unlike in numbers.
    for (let code = length ? next[length]++ : 0, bit = 0; bit < length; bit++, code >>= 1) codes[symbol] = codes[symbol] << 1 | code & 1;
  });
  return codes;
}

/** The lengths themselves, with runs written short: [symbol, extra bits, extra value]. */
function runs(lengths) {
  const out = [];
  for (let at = 0; at < lengths.length;) {
    const value = lengths[at];
    let count = 1;
    while (at + count < lengths.length && lengths[at + count] === value) count++;
    at += count;
    if (value) { out.push([value, 0, 0]); count--; }
    while (count >= 3) {
      const part = Math.min(count, value ? 6 : 138);
      out.push(value ? [16, 2, part - 3] : part < 11 ? [17, 3, part - 3] : [18, 7, part - 11]);
      count -= part;
    }
    while (count-- > 0) out.push([value, 0, 0]);
  }
  return out;
}

/** `words`: bytes both sides know, which the data can point back to. */
export function deflate(bytes, words) {
  const data = new Uint8Array(words.length + bytes.length);
  data.set(words);
  data.set(bytes, words.length);
  const parts = repeats(data, words.length);
  const literals = new Array(286).fill(0), distances = new Array(30).fill(0);
  literals[256] = 1;
  const symbols = parts.map(part => {
    if (typeof part === "number") { literals[part]++; return part; }
    const length = find(LENGTHS, part[0]), distance = find(DISTANCES, part[1]);
    literals[257 + length]++;
    distances[distance]++;
    return [length, part[0] - LENGTHS[length][0], distance, part[1] - DISTANCES[distance][0]];
  });
  const literalLengths = lengthsOf(literals, 15), distanceLengths = lengthsOf(distances, 15);
  while (literalLengths.length > 257 && !literalLengths[literalLengths.length - 1]) literalLengths.pop();
  while (distanceLengths.length > 1 && !distanceLengths[distanceLengths.length - 1]) distanceLengths.pop();
  const described = runs([...literalLengths, ...distanceLengths]), counts = new Array(19).fill(0);
  for (const [symbol] of described) counts[symbol]++;
  const ownLengths = lengthsOf(counts, 7), own = codesOf(ownLengths);
  let used = 19;
  while (used > 4 && !ownLengths[ORDER[used - 1]]) used--;

  const out = [];
  let hold = 0, held = 0;
  const put = (value, bits) => {
    hold |= value << held;
    held += bits;
    while (held >= 8) { out.push(hold & 255); hold >>>= 8; held -= 8; }
  };
  put(1, 1); put(2, 2);
  put(literalLengths.length - 257, 5); put(distanceLengths.length - 1, 5); put(used - 4, 4);
  for (let at = 0; at < used; at++) put(ownLengths[ORDER[at]], 3);
  for (const [symbol, bits, extra] of described) { put(own[symbol], ownLengths[symbol]); put(extra, bits); }
  const literalCodes = codesOf(literalLengths), distanceCodes = codesOf(distanceLengths);
  for (const part of symbols) {
    if (typeof part === "number") { put(literalCodes[part], literalLengths[part]); continue; }
    const [length, lengthRest, distance, distanceRest] = part;
    put(literalCodes[257 + length], literalLengths[257 + length]);
    put(lengthRest, LENGTHS[length][1]);
    put(distanceCodes[distance], distanceLengths[distance]);
    put(distanceRest, DISTANCES[distance][1]);
  }
  put(literalCodes[256], literalLengths[256]);
  if (held) out.push(hold & 255);
  return Uint8Array.from(out);
}
