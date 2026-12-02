import { ACTIVE, COMPLETE, LOCKED, type EdgeState } from "./contract";
import type { Point } from "../editor/geometry";

export const STROKE = 3;

export const EDGE_COLORS: Record<EdgeState, readonly [number, number, number, number]> = {
  [LOCKED]: [70, 74, 82, 255],
  [ACTIVE]: [214, 168, 62, 255],
  [COMPLETE]: [64, 168, 96, 255],
};

export function rasterPolyline(width: number, height: number, points: Point[], color: readonly [number, number, number, number]): Uint8Array {
  const buffer = new Uint8Array(width * height * 4);
  const radius = (STROKE - 1) >> 1;
  for (let index = 1; index < points.length; index++) {
    for (const point of bresenham(points[index - 1], points[index])) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          stamp(buffer, width, height, point.x + dx, point.y + dy, color);
        }
      }
    }
  }
  return buffer;
}

function stamp(buffer: Uint8Array, width: number, height: number, x: number, y: number, color: readonly [number, number, number, number]) {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= width || y >= height) return;
  const offset = (y * width + x) * 4;
  buffer[offset] = color[0];
  buffer[offset + 1] = color[1];
  buffer[offset + 2] = color[2];
  buffer[offset + 3] = color[3];
}

function bresenham(from: Point, to: Point): Point[] {
  let x0 = Math.round(from.x);
  let y0 = Math.round(from.y);
  const x1 = Math.round(to.x);
  const y1 = Math.round(to.y);
  const points: Point[] = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    points.push({ x: x0, y: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return points;
}
