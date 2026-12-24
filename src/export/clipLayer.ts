import { coverCrop, layerPlacement, type PageBackground } from "./background";

type Extent = { width: number; height: number };
type Pair = [number, number];
type Fragment = { offset: Pair; size: Pair; uv?: Pair; uv_size?: Pair; tiled?: boolean };

// Peel off at most one partial tile at the leading edge. Native tiling then
// starts at a tile boundary and handles any number of repeats and the tail.
function tileAxis(start: number, length: number, origin: number, period: number) {
  const phase = (start - origin) % period;
  const leading = phase ? Math.min(length, period - phase) : 0;
  const pieces = [];
  if (leading) pieces.push({ start, length: leading, uv: phase, span: leading });
  if (length > leading) pieces.push({ start: start + leading, length: length - leading, uv: 0, span: period });
  return pieces;
}

/**
 * A fixed layer of a full-screen book, whose viewport has no known size. Placed pictures keep their size
 * around the middle of the reference area; the others follow the viewport, which clips them.
 */
export function fullFixedLayer(bg: PageBackground, area: Extent) {
  if (!bg.placement && bg.fit !== "original") {
    const whole = { offset: [0, 0] as Pair, size: ["100%", "100%"] as [string, string] };
    if (bg.fit === "tile") return [{ ...whole, tiled: true }];
    if (bg.fit !== "cover") return [whole];
    // Keep the proportions by width; only a picture that is still too short is stretched to the full height.
    return [{ offset: whole.offset, size: ["100%", `${Number((bg.pixels[1] / bg.pixels[0] * 100).toFixed(3))}%x`] as [string, string],
      min_size: whole.size, anchor_from: "center", anchor_to: "center" }];
  }
  const { x, y, width, height } = layerPlacement(bg, bg.pixels, area);
  const shift = x - area.width / 2;
  return [{ offset: [`50% ${shift < 0 ? "-" : "+"} ${Math.abs(shift)}px`, y] as [string, number], size: [width, height] as Pair,
    ...(bg.fit === "tile" ? { tiled: true } : bg.fit === "cover" ? coverCrop(bg.pixels, [width, height]) : {}) }];
}

/** Clip in layer coordinates. The caller supplies page bounds for scrolling
 * layers and viewport bounds for fixed ones. UV coordinates are source pixels. */
export function clipLayer(bg: PageBackground, bounds: Extent, view: Extent): Fragment[] {
  const { x, y, width, height } = layerPlacement(bg, bg.pixels, view);
  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const w = Math.min(bounds.width, x + width) - left;
  const h = Math.min(bounds.height, y + height) - top;
  if (w <= 0 || h <= 0) return [];

  if (bg.fit === "tile") {
    const columns = tileAxis(left, w, x, bg.pixels[0]);
    const rows = tileAxis(top, h, y, bg.pixels[1]);
    const fragments: Fragment[] = [];
    for (const row of rows) for (const column of columns) {
      const part: Fragment = { offset: [column.start, row.start], size: [column.length, row.length] };
      if (column.uv || row.uv) {
        part.uv = [column.uv, row.uv];
        part.uv_size = [column.span, row.span];
      }
      if (!column.uv || !row.uv) part.tiled = true;
      fragments.push(part);
    }
    return fragments;
  }

  const part: Fragment = { offset: [left, top], size: [w, h] };
  // Cover is relative to the original placement, not the visible intersection.
  // Preserve fractional UVs so enlarging the bounds reveals the same image.
  const crop = bg.fit === "cover" ? coverCrop(bg.pixels, [width, height]) : undefined;
  if (left === x && top === y && x + width <= bounds.width && y + height <= bounds.height) {
    return [{ offset: [x, y], size: [width, height], ...crop }];
  }
  const [u, v] = crop?.uv ?? [0, 0];
  const [sx, sy] = crop?.uv_size ?? bg.pixels;
  part.uv = [u + (left - x) / width * sx, v + (top - y) / height * sy];
  part.uv_size = [w / width * sx, h / height * sy];
  return [part];
}
