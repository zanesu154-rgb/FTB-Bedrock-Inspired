import { zlibSync } from "fflate";

// Writes the smallest .mcstructure files that the reader has to understand (src/guide/mcstructure.ts).
const bytes = [];
const u16 = value => bytes.push(value & 255, value >> 8 & 255);
const i32 = value => bytes.push(value & 255, value >> 8 & 255, value >> 16 & 255, value >> 24 & 255);
const text = value => { const raw = new TextEncoder().encode(value); u16(raw.length); bytes.push(...raw); };
const named = (kind, name) => { bytes.push(kind); text(name); };
const ints = values => { bytes.push(3); i32(values.length); values.forEach(i32); };

/**
 * `form` is the version of the game: "1" up to 26.40, "2" with number arrays and one layer (26.50), "2z" packed as well (26.60).
 * `at` gives the number in the palette, or -1 for nothing. The file counts along z first, then y, then x.
 */
export function structureFile([width, height, depth], palette, at, form = "1") {
  bytes.length = 0;
  named(10, "");
  named(3, "format_version"); i32(form === "1" ? 1 : 2);
  if (form === "2z") { named(3, "compression"); i32(1); }
  named(9, "size"); ints([width, height, depth]);
  const before = bytes.length;
  named(10, "structure");
  const body = bytes.length;
  named(9, "block_indices"); bytes.push(form === "1" ? 9 : 11); i32(form === "1" ? 2 : 1);
  const places = Array.from({ length: width * height * depth }, (_, i) => at(Math.floor(i / depth / height), Math.floor(i / depth) % height, i % depth));
  if (form === "1") { ints(places); ints(places.map(() => -1)); } else { i32(places.length); places.forEach(i32); }
  named(9, "entities"); bytes.push(0); i32(0);
  named(10, "palette"); named(10, "default");
  named(9, "block_palette"); bytes.push(10); i32(palette.length);
  for (const [name, states = {}] of palette) {
    named(8, "name"); text(name);
    named(10, "states");
    for (const [key, value] of Object.entries(states)) if (typeof value === "string") { named(8, key); text(value); } else { named(3, key); i32(value); }
    bytes.push(0);
    named(3, "version"); i32(18163713);
    bytes.push(0);
  }
  named(10, "block_position_data"); bytes.push(0);
  bytes.push(0, 0, 0);
  if (form === "2z") {
    const packed = zlibSync(Uint8Array.from([10, 0, 0, ...bytes.slice(body)]));
    bytes.length = before;
    named(7, "structure"); i32(packed.length); bytes.push(...packed);
  }
  named(9, "structure_world_origin"); ints([0, 64, 0]);
  bytes.push(0);
  return Uint8Array.from(bytes);
}
