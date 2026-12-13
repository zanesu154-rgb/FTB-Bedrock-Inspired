import { uiText } from "../i18n/messages";
import { isPng } from "../skin/uploads";

export type Size = readonly [number, number];
type Insets = [number, number, number, number];
export type Rect = { x: number; y: number; width: number; height: number };
export type TextureMetadata = {
  nineslice_size: number | Insets;
  base_size?: Size;
  tiled?: boolean | "center";
};
export type Slice = { source: Rect; destination: Rect; tile: boolean };

export function pngSize(bytes: Uint8Array): Size {
  if (bytes.length < 24 || !isPng(bytes)) throw new Error(uiText("error.nineSlice.1"));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!width || !height) throw new Error(uiText("error.nineSlice.2"));
  return [width, height];
}

export function normalizeNineSlice(metadata: unknown, pixels: Size) {
  if (!metadata || typeof metadata !== "object") throw new Error(uiText("error.nineSlice.3"));
  const { nineslice_size, base_size = pixels, tiled } = metadata as TextureMetadata;
  const insets = typeof nineslice_size === "number" ? [nineslice_size, nineslice_size, nineslice_size, nineslice_size] : nineslice_size;
  if (!Array.isArray(insets) || insets.length !== 4 || !insets.every((value) => Number.isFinite(value) && value >= 0)) {
    throw new Error(uiText("error.nineSlice.4"));
  }
  if (!Array.isArray(base_size) || base_size.length !== 2 || !base_size.every((value) => Number.isFinite(value) && value > 0)) {
    throw new Error(uiText("error.nineSlice.5"));
  }
  const [left, top, right, bottom] = insets;
  if (left + right >= base_size[0] || top + bottom >= base_size[1]) throw new Error(uiText("error.nineSlice.6"));
  if (base_size[0] * pixels[1] !== base_size[1] * pixels[0]) throw new Error(uiText("error.nineSlice.7"));
  if (tiled !== undefined && typeof tiled !== "boolean" && tiled !== "center") throw new Error(uiText("error.nineSlice.8"));
  return { insets: insets as Insets, base: base_size, tile: tiled === true || tiled === "center" };
}

export function renderNineSlice(pixels: Size, metadata: TextureMetadata, width: number, height: number): Slice[] {
  const { insets: [left, top, right, bottom], base, tile } = normalizeNineSlice(metadata, pixels);
  const xs = sliceAxis(pixels[0], base[0], left, right, width);
  const ys = sliceAxis(pixels[1], base[1], top, bottom, height);
  return ys.flatMap((y, row) => xs.flatMap((x, column) =>
    x.destLength > 0 && y.destLength > 0 ? [{
      source: { x: x.source, y: y.source, width: x.sourceLength, height: y.sourceLength },
      destination: { x: x.dest, y: y.dest, width: x.destLength, height: y.destLength },
      tile: tile && row === 1 && column === 1,
    }] : [],
  ));
}

function sliceAxis(pixels: number, base: number, start: number, end: number, target: number) {
  const factor = pixels / base;
  const fitting = start + end > target ? target / (start + end) : 1;
  const leading = start * fitting;
  const trailing = end * fitting;
  return [
    { source: 0, sourceLength: leading * factor, dest: 0, destLength: leading },
    { source: start * factor, sourceLength: (base - start - end) * factor, dest: leading, destLength: Math.max(0, target - leading - trailing) },
    { source: pixels - trailing * factor, sourceLength: trailing * factor, dest: target - trailing, destLength: trailing },
  ];
}
