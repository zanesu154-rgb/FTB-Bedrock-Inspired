import { encodePNG } from "./png";

const pattern = [
  "...rrrr...",
  "..rrrrrr..",
  ".rrrrrrrr.",
  "rrrrwwrrrr",
  "rrrrwwrrrr",
  "rrrrwwrrrr",
  "rrrrrrrrrr",
  ".rrrwwrrr.",
  "..rrrrrr..",
  "...rrrr...",
];

export function alertBadge(scale = 4) {
  const size = pattern.length * scale;
  const pixels = new Uint8Array(size * size * 4);
  const colors = { r: [207, 57, 60, 255], w: [255, 255, 255, 255] };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = pattern[Math.floor(y / scale)][Math.floor(x / scale)];
      if (value === "r" || value === "w") pixels.set(colors[value], (y * size + x) * 4);
    }
  }
  return encodePNG(pixels, size, size);
}
