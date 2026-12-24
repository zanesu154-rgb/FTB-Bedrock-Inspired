import { decode } from "fast-png";
import type { Station } from "../schema/quest";
import { STATION_DETAIL, stationLayers, type StationArt } from "../schema/station";
import { encodePNG } from "./png";

type Picture = { width: number; height: number; rgba: Uint8Array };

function picture(bytes: Uint8Array): Picture {
  const { width, height, data, channels, palette, depth } = decode(bytes);
  const rgba = new Uint8Array(width * height * 4);
  if (depth < 8) {
    // Indexed pictures of few colours pack several pixels into a byte; each row starts on a new one.
    const row = Math.ceil(width * depth / 8);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const byte = Number(data[y * row + (x * depth >> 3)]);
      const value = byte >> 8 - depth - x * depth % 8 & (1 << depth) - 1;
      const grey = Math.round(value * 255 / ((1 << depth) - 1));
      const [r, g, b, a = 255] = palette?.[value] ?? [grey, grey, grey];
      rgba.set([r, g, b, a], (y * width + x) * 4);
    }
    return { width, height, rgba };
  }
  const level = (i: number) => depth === 16 ? Number(data[i]) >> 8 : Number(data[i]);
  for (let i = 0; i < width * height; i++) {
    const at = i * channels;
    if (palette) {
      const [r, g, b, a = 255] = palette[Number(data[at])];
      rgba.set([r, g, b, a], i * 4);
    } else if (channels < 3) rgba.set([level(at), level(at), level(at), channels === 2 ? level(at + 1) : 255], i * 4);
    else rgba.set([level(at), level(at + 1), level(at + 2), channels === 4 ? level(at + 3) : 255], i * 4);
  }
  return { width, height, rgba };
}

/**
 * Paints a station into one texture, so that a book opens equally fast however many parts it has.
 * Pictures that are sharper than the parts make the whole texture larger.
 */
export function paintStation(station: Station, art: (name: StationArt) => Uint8Array, image: (assetId: string) => Uint8Array | undefined): Uint8Array {
  const layers = stationLayers(station).flatMap(layer => {
    const bytes = "art" in layer ? art(layer.art) : image(layer.assetId);
    return bytes ? [{ ...layer, source: picture(bytes) }] : [];
  });
  const detail = Math.min(STATION_DETAIL, Math.max(1, ...layers.map(({ source, width, height, turn = 0 }) =>
    Math.ceil(Math.max(source.width / (turn % 2 ? height : width), source.height / (turn % 2 ? width : height))))));
  const [width, height] = [station.size[0] * detail, station.size[1] * detail];
  const out = new Uint8Array(width * height * 4);
  for (const { x, y, width: w, height: h, turn = 0, source } of layers) {
    for (let py = Math.max(0, y * detail); py < Math.min(height, (y + h) * detail); py++) {
      for (let px = Math.max(0, x * detail); px < Math.min(width, (x + w) * detail); px++) {
        const u = (px + 0.5 - x * detail) / (w * detail), v = (py + 0.5 - y * detail) / (h * detail);
        const [su, sv] = turn === 1 ? [v, 1 - u] : turn === 2 ? [1 - u, 1 - v] : turn === 3 ? [1 - v, u] : [u, v];
        const from = (Math.floor(sv * source.height) * source.width + Math.floor(su * source.width)) * 4;
        const to = (py * width + px) * 4;
        const alpha = source.rgba[from + 3] / 255, under = out[to + 3] / 255 * (1 - alpha), sum = alpha + under;
        if (!alpha) continue;
        for (let c = 0; c < 3; c++) out[to + c] = Math.round((source.rgba[from + c] * alpha + out[to + c] * under) / sum);
        out[to + 3] = Math.round(sum * 255);
      }
    }
  }
  return encodePNG(out, width, height);
}
