import { frameSize, NODE_HALF, type Point } from "./geometry";

export const firstSafeCenter = { x: NODE_HALF, y: NODE_HALF };

export function inPageSafeArea(point: Point & { frameSize?: number }, page: { width: number; height: number }) {
  const half = frameSize(point) / 2;
  return point.x - half >= 0 && point.y - half >= 0
    && point.x + half <= page.width && point.y + half <= page.height;
}
