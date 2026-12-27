import tiles from "./edgeTiles.json";
import type { EdgeState } from "./contract";
import { bytesOf } from "../skin/colors";
import type { Point } from "../editor/geometry";
import { encodePNG } from "./png";

export const STROKE = 8;
const MAX_SCALE = 4;
const MAX_SIDE = 2048;
const MAX_PIXELS = 2_097_152;
export type EdgeWidth = 4 | 6 | 8;
export type EdgeTextureState = EdgeState | "hover";
const PERIOD = 8;
const SAMPLE_OFFSETS = [.25, .75];

const hoverTile = (source: number[][][]) => {
  const high = Math.max(...source.flatMap(row => row.map(c => c[0])));
  return source.map(row => row.map(c => c[0] === high ? [255, 255, 255] : [210, 210, 210]));
};
const edgeTiles: Record<EdgeTextureState, { horizontal: number[][][]; vertical: number[][][] }> = {
  ...tiles,
  hover: { horizontal: hoverTile(tiles.active.horizontal), vertical: hoverTile(tiles.active.vertical) },
};

/**
 * The tile of a state in an author's colour. The arrows keep how much darker they are than the line,
 * but on a line that is nearly black they turn lighter, or they would vanish.
 */
const paintedTiles = new Map<string, typeof edgeTiles["locked"]>();
function tilesFor(state: EdgeTextureState, color?: string) {
  if (!color) return edgeTiles[state];
  const key = state + color, hit = paintedTiles.get(key);
  if (hit) return hit;
  const main = bytesOf(color), source = edgeTiles[state];
  const high = Math.max(...source.horizontal.flatMap(row => row.map(c => c[0]))), low = Math.min(...source.horizontal.flatMap(row => row.map(c => c[0])));
  const arrow = Math.max(...main) < 48 ? main.map(value => value + 40) : main.map(value => Math.round(value * low / high));
  const paint = (rows: number[][][]) => rows.map(row => row.map(c => c[0] === high ? main : arrow));
  const tiles = { horizontal: paint(source.horizontal), vertical: paint(source.vertical) };
  paintedTiles.set(key, tiles);
  return tiles;
}

type Area = { x: number; y: number; width: number; height: number };

export function edgePixelSize(width: number, height: number) {
  const limit = Math.min(MAX_SCALE, MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
  const scale = limit >= 1 ? Math.floor(limit) : limit;
  return { scale, width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

// Edge textures depend only on their arguments. Rasterizing and encoding them is most of the
// work of a preview rebuild, so keep recent results; an edit then re-renders only changed edges.
const EDGE_CACHE_LIMIT = 4096;
const edgeCache = new Map<string, ReturnType<typeof renderEdgeTexture>>();

export function edgeTexture(width: number, height: number, points: Point[], state: EdgeTextureState, crop = false, stroke: EdgeWidth = STROKE, color?: string) {
  const key = `${width},${height},${state}${color ?? ""},${crop ? 1 : 0},${stroke}|${points.map(point => `${point.x},${point.y}`).join(";")}`;
  const hit = edgeCache.get(key);
  if (hit) {
    edgeCache.delete(key);
    edgeCache.set(key, hit);
    return hit;
  }
  const result = renderEdgeTexture(width, height, points, state, crop, stroke, color);
  edgeCache.set(key, result);
  if (edgeCache.size > EDGE_CACHE_LIMIT) edgeCache.delete(edgeCache.keys().next().value!);
  return result;
}

/** Where edgeTexture's cropped image would sit, without rasterizing it (preview of hidden pages). */
export function edgeTextureRect(width: number, height: number, points: Point[], stroke: EdgeWidth = STROKE) {
  const pixels = edgePixelSize(width, height);
  const scaleX = pixels.width / width;
  const scaleY = pixels.height / height;
  const page = { x: 0, y: 0, width: pixels.width, height: pixels.height };
  const clipped = points.length > 1 ? bounds(points, scaleX, scaleY, page, stroke / 2) : { x: 0, y: 0, width: 1, height: 1 };
  const area = clipped.width && clipped.height ? clipped : { ...clipped, width: 1, height: 1 };
  return { x: area.x / scaleX, y: area.y / scaleY, width: area.width / scaleX, height: area.height / scaleY };
}

function renderEdgeTexture(width: number, height: number, points: Point[], state: EdgeTextureState, crop: boolean, stroke: EdgeWidth, color?: string) {
  const pixels = edgePixelSize(width, height);
  const scaleX = pixels.width / width;
  const scaleY = pixels.height / height;
  const page = { x: 0, y: 0, width: pixels.width, height: pixels.height };
  const clipped = !crop ? page : points.length > 1
    ? bounds(points, scaleX, scaleY, page, stroke / 2) : { x: 0, y: 0, width: 1, height: 1 };
  const area = clipped.width && clipped.height ? clipped : { ...clipped, width: 1, height: 1 };
  const rgba = rasterize(points, tilesFor(state, color), scaleX, scaleY, area, stroke);
  return {
    bytes: encodePNG(rgba, area.width, area.height, 3), pixelWidth: area.width, pixelHeight: area.height,
    x: area.x / scaleX, y: area.y / scaleY, width: area.width / scaleX, height: area.height / scaleY,
  };
}

function bounds(points: readonly Point[], sx: number, sy: number, clip: Area, half: number): Area {
  const x = Math.max(clip.x, Math.floor((Math.min(...points.map(p => p.x)) - half) * sx));
  const y = Math.max(clip.y, Math.floor((Math.min(...points.map(p => p.y)) - half) * sy));
  const right = Math.min(clip.x + clip.width, Math.ceil((Math.max(...points.map(p => p.x)) + half) * sx));
  const bottom = Math.min(clip.y + clip.height, Math.ceil((Math.max(...points.map(p => p.y)) + half) * sy));
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

function rasterize(points: readonly Point[], tiles: typeof edgeTiles["locked"], sx: number, sy: number, area: Area, stroke: EdgeWidth) {
  const half = stroke / 2;
  // Half a pixel diagonal in page units: a sub-sample can sit at most this far from the centre.
  const margin = Math.SQRT1_2 / Math.min(sx, sy);
  const pixels = new Uint8Array(area.width * area.height * 4);
  let distance = 0;
  function paint(box: Area, sample: (x: number, y: number) => number[] | undefined, span?: (y: number) => readonly [number, number] | undefined) {
    for (let y = box.y; y < box.y + box.height; y++) {
      let from = box.x, to = box.x + box.width;
      if (span) {
        // Only the pixels whose centre lies within reach of the stroke on this row can be hit.
        const range = span((y + .5) / sy);
        if (!range) continue;
        from = Math.max(from, Math.floor(range[0] * sx - .5));
        to = Math.min(to, Math.ceil(range[1] * sx + .5));
      }
      for (let x = from; x < to; x++) {
      const i = ((y - area.y) * area.width + x - area.x) * 4;
      if (pixels[i + 3] === 255) continue;
      let count = 0, red = 0, green = 0, blue = 0;
      for (const dy of SAMPLE_OFFSETS) for (const dx of SAMPLE_OFFSETS) {
        const color = sample((x + dx) / sx, (y + dy) / sy);
        if (!color) continue;
        count++;
        red += color[0];
        green += color[1];
        blue += color[2];
      }
      const alpha = Math.round(count * 255 / 4);
      if (!count || alpha <= pixels[i + 3]) continue;
      pixels[i] = Math.round(red / count);
      pixels[i + 1] = Math.round(green / count);
      pixels[i + 2] = Math.round(blue / count);
      pixels[i + 3] = alpha;
      }
    }
  }

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const ux = dx / length, uy = dy / length;
    const tile = tiles[dx === 0 ? "vertical" : "horizontal"];
    paint(bounds([a, b], sx, sy, area, half), (x, y) => {
      const along = (x - a.x) * ux + (y - a.y) * uy;
      const across = -(x - a.x) * uy + (y - a.y) * ux + half;
      if (along < 0 || along > length || across < 0 || across >= stroke) return;
      const period = dx && dy ? PERIOD + (6 * Math.SQRT2 - PERIOD) * 2 * Math.abs(ux * uy) : PERIOD;
      const column = Math.min(PERIOD - 1, Math.floor((distance + along) % period / period * PERIOD));
      return tile[Math.min(STROKE - 1, Math.floor(across * STROKE / stroke))][column];
    }, y => {
      // along(x) = (x - a.x)·ux + (y - a.y)·uy and across(x) = -(x - a.x)·uy + (y - a.y)·ux + half are
      // linear in x; intersect the x ranges where both stay within the stroke (plus a margin).
      let lo = -Infinity, hi = Infinity;
      const clamp = (base: number, slope: number, min: number, max: number) => {
        if (Math.abs(slope) < 1e-12) {
          if (base < min || base > max) { lo = Infinity; hi = -Infinity; }
          return;
        }
        const p = (min - base) / slope, q = (max - base) / slope;
        lo = Math.max(lo, Math.min(p, q));
        hi = Math.min(hi, Math.max(p, q));
      };
      clamp(-a.x * ux + (y - a.y) * uy, ux, -margin, length + margin);
      clamp(a.x * uy + (y - a.y) * ux + half, -uy, -margin, stroke + margin);
      return lo <= hi ? [lo, hi] as const : undefined;
    });
    distance += length;
  }

  const joint = tiles.vertical[0][5];
  for (const vertex of points.slice(1, -1)) {
    paint(bounds([vertex], sx, sy, area, half),
      (x, y) => (x - vertex.x) ** 2 + (y - vertex.y) ** 2 <= half ** 2 ? joint : undefined);
  }
  return pixels;
}
