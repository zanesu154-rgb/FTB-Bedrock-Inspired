import { firstSafeCenter, inPageSafeArea } from "./safeArea";
import { NODE_HALF, NODE_SIZE, boxesOverlap, type Point } from "./geometry";

export const MAX_ROW_STEP = 256;
export const NODE_STEP = NODE_SIZE + 6;
export const STARTER_PAGE = { width: 158, height: 120 };
export const WIDE_PAGE = { width: 512, height: 200 };

export function anchorOffset(parent: Point & { width: number; height: number }, size: [number, number],
  offset: [number, number], from: [number, number] = [0, 0], to: [number, number] = [0, 0]): Point {
  return {
    x: parent.x + parent.width * from[0] - size[0] * to[0] + offset[0],
    y: parent.y + parent.height * from[1] - size[1] * to[1] + offset[1],
  };
}

export function pointsInMarquee<T extends Point>(nodes: T[], start: Point, end: Point): T[] {
  return nodes.filter(({ x, y }) => x >= Math.min(start.x, end.x) - NODE_HALF
    && x <= Math.max(start.x, end.x) + NODE_HALF
    && y >= Math.min(start.y, end.y) - NODE_HALF && y <= Math.max(start.y, end.y) + NODE_HALF);
}

export function canPlace(points: Point[], occupied: Point[], page: { width: number; height: number }): boolean {
  return points.every((point, index) => Number.isInteger(point.x) && Number.isInteger(point.y)
    && inPageSafeArea(point, page)
    && !occupied.some((other) => boxesOverlap(point, other))
    && !points.slice(0, index).some((other) => boxesOverlap(point, other)));
}

export function chainPoints(origin: Point, count: number, axis: "x" | "y", skipOrigin: boolean, step = NODE_STEP): Point[] {
  return Array.from({ length: count }, (_, index) => ({
    ...origin,
    [axis]: origin[axis] + (index + Number(skipOrigin)) * step,
  }));
}

export function arrangePoints<T extends Point>(nodes: T[], axis: "x" | "y", distribute: boolean): T[] {
  if (!nodes.length) return [];
  const sorted = [...nodes].sort((left, right) => left[axis] - right[axis]);
  const first = sorted[0][axis];
  const step = (sorted[sorted.length - 1][axis] - first) / Math.max(1, sorted.length - 1);
  return sorted.map((node, index) => ({ ...node, [axis]: Math.round(first + (distribute ? step * index : 0)) }));
}

export function pastePoints<T extends Point>(nodes: T[], occupied: Point[], page: { width: number; height: number }): T[] | undefined {
  if (canPlace(nodes, occupied, page)) return nodes;
  const minX = Math.min(...nodes.map(({ x }) => x));
  const minY = Math.min(...nodes.map(({ y }) => y));
  const width = Math.max(...nodes.map(({ x }) => x)) - minX;
  const height = Math.max(...nodes.map(({ y }) => y)) - minY;
  for (let y = firstSafeCenter.y; y + height <= page.height - NODE_HALF; y += NODE_SIZE) {
    for (let x = firstSafeCenter.x; x + width <= page.width - NODE_HALF; x += NODE_SIZE) {
      const translated = nodes.map((node) => ({ ...node, x: x + node.x - minX, y: y + node.y - minY }));
      if (canPlace(translated, occupied, page)) return translated;
    }
  }
}

export function snapToAxes(point: Point, candidates: readonly Point[], tolerance = 3): Point {
  const nearest = (axis: "x" | "y") => candidates.reduce((best, candidate) =>
    Math.abs(candidate[axis] - point[axis]) < Math.abs(best - point[axis]) ? candidate[axis] : best, Infinity);
  const x = nearest("x");
  const y = nearest("y");
  return {
    x: Math.abs(x - point.x) <= tolerance ? x : Math.round(point.x),
    y: Math.abs(y - point.y) <= tolerance ? y : Math.round(point.y),
  };
}

export type ResizeDirection = { x: -1 | 0 | 1; y: -1 | 0 | 1 };

export function resizePageBounds(page: { width: number; height: number }, direction: ResizeDirection, delta: Point,
  content?: { left: number; right: number; top: number; bottom: number }, maxWidth = 4096, maxHeight = 4096) {
  function axis(size: number, edge: -1 | 0 | 1, move: number, min: number, max: number) {
    if (!edge) return { offset: 0, length: size, limited: false };
    const requested = size + edge * Math.round(move);
    const limit = Math.max(1, max);
    const length = Math.min(limit, Math.max(1, Math.ceil(min), requested));
    return { offset: edge === -1 ? size - length : 0, length, limited: length !== requested };
  }
  const horizontal = axis(page.width, direction.x, delta.x,
    content ? direction.x < 0 ? page.width - content.left : content.right : 1, maxWidth);
  const vertical = axis(page.height, direction.y, delta.y,
    content ? direction.y < 0 ? page.height - content.top : content.bottom : 1, maxHeight);
  return { x: horizontal.offset, y: vertical.offset, width: horizontal.length, height: vertical.length,
    limited: horizontal.limited || vertical.limited };
}
