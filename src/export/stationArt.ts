import { decodeTexture } from "../editor/textureAsset";
import type { Station } from "../schema/quest";
import { STATION_DETAIL, stationLayers, type StationArt, type StationLayer } from "../schema/station";
import { encodePNG } from "./png";

/**
 * Paints a station into one texture, so that a book opens equally fast however many parts it has.
 * Pictures that are sharper than the parts make the whole texture larger.
 */
export function paintStation(station: Station, art: (name: StationArt) => Uint8Array, image: (assetId: string) => Uint8Array | undefined, content: StationLayer[] = stationLayers(station)): Uint8Array {
  const layers = content.flatMap(layer => {
    const bytes = "art" in layer ? art(layer.art) : image(layer.assetId);
    return bytes ? [{ ...layer, source: decodeTexture(bytes) }] : [];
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
