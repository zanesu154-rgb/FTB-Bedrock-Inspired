import { convertIndexedToRgb, decode, hasPngSignature } from "fast-png";
import { encodePNG } from "../export/png";

export type Pixels = { width: number; height: number; rgba: Uint8Array };
const side = 64;

export function decodeTexture(bytes: Uint8Array): Pixels {
  if (!hasPngSignature(bytes)) return decodeTga(bytes);
  const png = decode(bytes);
  const { width, height } = png;
  const data = png.palette ? convertIndexedToRgb(png) : png.data;
  const channels = png.palette ? data.length / (width * height) : png.channels;
  const rgba = new Uint8Array(width * height * 4);
  const max = png.palette ? 255 : 2 ** png.depth - 1;
  const scale = (value: number) => Math.round(value * 255 / max);
  for (let i = 0; i < width * height; i++) {
    const p = i * channels;
    const get = (channel: number) => {
      if (max >= 255) return data[p + channel];
      const rowBytes = Math.ceil(width * png.depth / 8);
      const bit = (i % width) * png.depth;
      return (data[Math.floor(i / width) * rowBytes + (bit >> 3)] >> (8 - png.depth - (bit & 7))) & max;
    };
    const r = get(0), g = channels < 3 ? r : get(1), b = channels < 3 ? r : get(2);
    const transparent = png.transparency && r === png.transparency[0] &&
      (channels < 3 || g === png.transparency[1] && b === png.transparency[2]);
    rgba.set([scale(r), scale(g), scale(b), channels === 2 || channels === 4 ? scale(get(channels - 1)) : transparent ? 0 : 255], i * 4);
  }
  return { rgba, width, height };
}

function decodeTga(bytes: Uint8Array): Pixels {
  const width = bytes[12] | bytes[13] << 8;
  const height = bytes[14] | bytes[15] << 8;
  const stride = bytes[16] / 8;
  const type = bytes[2];
  if (bytes.length < 18 || bytes[1] || ![2, 10].includes(type) || ![3, 4].includes(stride) ||
      width < 1 || height < 1 || width * height > 4096 ** 2) throw Error("Unsupported texture image");
  let offset = 18 + bytes[0];
  let i = 0;
  const rgba = new Uint8Array(width * height * 4);
  while (i < width * height) {
    const header = type === 10 ? bytes[offset++] : 0;
    const count = (header & 127) + 1;
    const repeated = (header & 128) !== 0;
    if (i + count > width * height || offset + (repeated ? 1 : count) * stride > bytes.length) throw Error("Truncated texture");
    for (let n = 0; n < count; n++, i++) {
      const x = bytes[17] & 16 ? width - 1 - i % width : i % width;
      const row = Math.floor(i / width);
      const y = bytes[17] & 32 ? row : height - 1 - row;
      const p = offset + (repeated ? 0 : n) * stride;
      rgba.set([bytes[p + 2], bytes[p + 1], bytes[p], stride === 4 ? bytes[p + 3] : 255], (y * width + x) * 4);
    }
    offset += (repeated ? 1 : count) * stride;
  }
  return { width, height, rgba };
}

export function flatIcon(image: Pixels): Uint8Array {
  const rgba = new Uint8Array(side * side * 4);
  const scale = side / Math.max(image.width, image.height);
  const w = Math.max(1, Math.round(image.width * scale));
  const h = Math.max(1, Math.round(image.height * scale));
  const left = Math.floor((side - w) / 2);
  const top = Math.floor((side - h) / 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const source = (Math.floor(y * image.height / h) * image.width + Math.floor(x * image.width / w)) * 4;
    rgba.set(image.rgba.subarray(source, source + 4), ((top + y) * side + left + x) * 4);
  }
  return encodePNG(rgba, side, side, 3);
}

export function cubeIcon(top: Pixels, left: Pixels, right: Pixels): Uint8Array {
  const rgba = new Uint8Array(side * side * 4);
  function face(image: Pixels, ox: number, oy: number, ux: number, uy: number, vx: number, vy: number, shade: number) {
    const determinant = ux * vy - uy * vx;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const dx = x + 0.5 - ox, dy = y + 0.5 - oy;
      const u = (dx * vy - dy * vx) / determinant;
      const v = (ux * dy - uy * dx) / determinant;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      const source = (Math.floor(v * image.height) * image.width + Math.floor(u * image.width)) * 4;
      const target = (y * side + x) * 4;
      for (let channel = 0; channel < 3; channel++) rgba[target + channel] = Math.round(image.rgba[source + channel] * shade);
      rgba[target + 3] = image.rgba[source + 3];
    }
  }
  // Release oak planks have a 56px opaque span and a 2:1 top face.
  face(top, 32, 1, 28, 14, -28, 14, 1);
  face(left, 4, 15, 28, 14, 0, 34, 0.8);
  face(right, 32, 29, 28, -14, 0, 34, 0.6);
  return encodePNG(rgba, side, side, 3);
}

export function colorEgg(base: string, overlay: string): Uint8Array {
  const rgba = new Uint8Array(16 ** 2 * 4);
  const rgb = (color: string) => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const shell = rgb(base), spot = rgb(overlay);
  for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
    const u = (x - 7.5) / (y < 8 ? 5.3 : 6.4), v = (y - 7.5) / 7.2;
    if (u * u + v * v > 1) continue;
    const color = [[6, 4], [10, 7], [4, 9], [9, 12]].some(([a, b]) => (x - a) ** 2 + (y - b) ** 2 <= 2) ? spot : shell;
    const shade = x > 10 || y > 12 ? 0.76 : 1;
    rgba.set([...color.map(channel => Math.round(channel * shade)), 255], (y * 16 + x) * 4);
  }
  return flatIcon({ width: 16, height: 16, rgba });
}
