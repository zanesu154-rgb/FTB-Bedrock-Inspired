import { JOURNAL_FLOW } from "../export/journal";
import type { Point } from "./geometry";

export const JOURNAL_NODE_SIZE = 28;
export const JOURNAL_HIT_SIZE = 32;
export const JOURNAL_PAGE_MAX = { width: JOURNAL_FLOW.inner.width, height: JOURNAL_FLOW.inner.height };
export const JOURNAL_GRID = 6;
export const JOURNAL_HEADER = 20;
export const JOURNAL_NODE_MIN_Y = 22;
export const JOURNAL_COLUMN_STEP = 48;
export const JOURNAL_ROW_STEP = 32;

/** Keep a 28×28 node centre inside the flowchart inner box. */
export function clampJournalNode(point: Point): Point {
  const half = JOURNAL_NODE_SIZE / 2;
  const { inner } = JOURNAL_FLOW;
  return {
    x: Math.min(inner.x + inner.width - half, Math.max(inner.x + half, point.x)),
    y: Math.min(inner.y + inner.height - half, Math.max(inner.y + half, point.y)),
  };
}

export function journalPageOverflow(page: { width: number; height: number }) {
  return page.width > JOURNAL_PAGE_MAX.width || page.height > JOURNAL_PAGE_MAX.height;
}

export function clampJournalPage(width: number, height: number) {
  return {
    width: Math.min(JOURNAL_PAGE_MAX.width, Math.max(1, Math.round(width))),
    height: Math.min(JOURNAL_PAGE_MAX.height, Math.max(1, Math.round(height))),
  };
}

export function snapJournalGrid(value: number) {
  return Math.round(value / JOURNAL_GRID) * JOURNAL_GRID;
}

type JournalNode = Point & { id: string };

/** Auto journal edges the author has not given a route or waypoints. */
export function journalAutoPath(from: JournalNode, to: JournalNode, siblings: readonly JournalNode[]): Point[] | undefined {
  if (to.x <= from.x || to.x === from.x) return undefined;
  const half = JOURNAL_NODE_SIZE / 2;
  const start = { x: from.x + half, y: from.y };
  const end = { x: to.x - half, y: to.y };
  if (from.y === to.y) return [start, end];
  const column = siblings.filter(node => node.x > from.x);
  const left = Math.min(...(column.length ? column : [to]).map(node => node.x - half));
  const mid = Math.round((start.x + left) / 2);
  if (mid <= start.x || mid >= end.x) return undefined;
  return [start, { x: mid, y: from.y }, { x: mid, y: to.y }, end];
}
export const JOURNAL_LINE_COLOR = "#6E523A";

export type JournalDir = "l" | "r" | "u" | "d";

export type JournalLinePiece = {
  kind: "line" | "joint" | "arrow";
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

const opposite: Record<JournalDir, JournalDir> = { l: "r", r: "l", u: "d", d: "u" };
const joints: Record<string, string> = {
  ru: "journal_line_corner_bl",
  lu: "journal_line_corner_br",
  rd: "journal_line_corner_tl",
  ld: "journal_line_corner_tr",
  lru: "journal_line_t_up",
  lrd: "journal_line_t_down",
  lud: "journal_line_t_left",
  rud: "journal_line_t_right",
  lrud: "journal_line_cross",
};

const keyOf = (x: number, y: number) => x + "," + y;

function boundary(node: Point, toward: Point, half: number): Point {
  if (toward.x !== node.x) return { x: node.x + Math.sign(toward.x - node.x) * half, y: node.y };
  return { x: node.x, y: node.y + Math.sign(toward.y - node.y || 1) * half };
}

/** Keep the route bends, square the path off, and stop at the 28px node edge. */
export function journalRoute(points: readonly Point[], from: Point, to: Point): Point[] {
  if (points.length < 2) return [];
  const path = orthogonalPath([{ x: from.x, y: from.y }, ...points.slice(1, -1), { x: to.x, y: to.y }]);
  if (path.length < 2) return [];
  const half = JOURNAL_NODE_SIZE / 2;
  path[0] = boundary(from, path[1], half);
  path[path.length - 1] = boundary(to, path[path.length - 2], half);
  return path;
}

/** Keep the existing route, and insert one bend wherever a segment is diagonal. */
export function orthogonalPath(points: readonly Point[]): Point[] {
  const path: Point[] = [];
  for (const raw of points) {
    const point = { x: Math.round(raw.x), y: Math.round(raw.y) };
    const previous = path[path.length - 1];
    if (!previous) {
      path.push(point);
      continue;
    }
    if (previous.x !== point.x && previous.y !== point.y) path.push({ x: point.x, y: previous.y });
    if (previous.x !== point.x || previous.y !== point.y) path.push(point);
  }
  return path;
}

function link(links: Map<string, Set<JournalDir>>, x: number, y: number, dir: JournalDir) {
  const key = keyOf(x, y);
  const set = links.get(key) ?? new Set<JournalDir>();
  set.add(dir);
  links.set(key, set);
}

function walk(links: Map<string, Set<JournalDir>>, from: Point, to: Point) {
  const dx = Math.sign(to.x - from.x);
  const dy = Math.sign(to.y - from.y);
  if (!dx && !dy) return;
  const dir: JournalDir = dx > 0 ? "r" : dx < 0 ? "l" : dy > 0 ? "d" : "u";
  let x = from.x;
  let y = from.y;
  while (x !== to.x || y !== to.y) {
    link(links, x, y, dir);
    x += dx;
    y += dy;
    link(links, x, y, opposite[dir]);
  }
}

function jointName(dirs: Set<JournalDir>) {
  return joints[(["l", "r", "u", "d"] as const).filter(dir => dirs.has(dir)).join("")];
}

/** 5×5 sprites sit on the line axis at local x=2 / y=2. */
function spriteBox(x: number, y: number) {
  return { x: x - 2, y: y - 2, width: 5, height: 5 };
}

function arrowBox(x: number, y: number, dir: JournalDir) {
  if (dir === "r") return { x: x - 4, y: y - 2, width: 5, height: 5 };
  if (dir === "l") return { x, y: y - 2, width: 5, height: 5 };
  if (dir === "d") return { x: x - 2, y: y - 4, width: 5, height: 5 };
  return { x: x - 2, y, width: 5, height: 5 };
}

export function journalLinePieces(paths: readonly { points: readonly Point[]; arrow?: boolean }[]): JournalLinePiece[] {
  const links = new Map<string, Set<JournalDir>>();
  const arrows: JournalLinePiece[] = [];
  const covered = new Set<string>();
  for (const path of paths) {
    const points = orthogonalPath(path.points);
    for (let index = 0; index < points.length - 1; index++) walk(links, points[index], points[index + 1]);
    if (!path.arrow || points.length < 2) continue;
    const end = points[points.length - 1];
    const previous = points[points.length - 2];
    const dir: JournalDir = end.x > previous.x ? "r" : end.x < previous.x ? "l" : end.y > previous.y ? "d" : "u";
    const box = arrowBox(end.x, end.y, dir);
    arrows.push({ kind: "arrow", name: "journal_arrow_" + dir, ...box });
    for (let y = box.y; y < box.y + box.height; y++) {
      for (let x = box.x; x < box.x + box.width; x++) covered.add(keyOf(x, y));
    }
  }

  const pieces: JournalLinePiece[] = [];
  const jointsAt = new Set<string>();
  for (const [key, dirs] of links) {
    const name = jointName(dirs);
    if (!name || covered.has(key)) continue;
    const [x, y] = key.split(",").map(Number);
    jointsAt.add(key);
    pieces.push({ kind: "joint", name, ...spriteBox(x, y) });
  }

  const straight = (x: number, y: number, dir: JournalDir) => {
    const dirs = links.get(keyOf(x, y));
    return !!dirs && dirs.size === 2 && dirs.has(dir) && dirs.has(opposite[dir]) && !jointsAt.has(keyOf(x, y)) && !covered.has(keyOf(x, y));
  };

  const seen = new Set<string>();
  for (const key of links.keys()) {
    if (seen.has(key)) continue;
    const [x, y] = key.split(",").map(Number);
    if (straight(x, y, "r") || straight(x, y, "l")) {
      let left = x;
      let right = x;
      while (straight(left - 1, y, "r")) left--;
      while (straight(right + 1, y, "r")) right++;
      for (let cursor = left; cursor <= right; cursor++) seen.add(keyOf(cursor, y));
      pieces.push({ kind: "line", name: "journal_line_px", x: left, y, width: right - left + 1, height: 1 });
    } else if (straight(x, y, "u") || straight(x, y, "d")) {
      let top = y;
      let bottom = y;
      while (straight(x, top - 1, "d")) top--;
      while (straight(x, bottom + 1, "d")) bottom++;
      for (let cursor = top; cursor <= bottom; cursor++) seen.add(keyOf(x, cursor));
      pieces.push({ kind: "line", name: "journal_line_px", x, y: top, width: 1, height: bottom - top + 1 });
    }
  }
  for (const key of links.keys()) {
    if (seen.has(key) || jointsAt.has(key) || covered.has(key)) continue;
    const [x, y] = key.split(",").map(Number);
    pieces.push({ kind: "line", name: "journal_line_px", x, y, width: 1, height: 1 });
  }
  return [...pieces, ...arrows];
}

export function journalBadge(state: string) {
  if (state === "complete") return "journal_badge_done";
  if (state === "claimable") return "journal_badge_claimable";
  if (state === "locked") return "journal_badge_lock";
  return undefined;
}
