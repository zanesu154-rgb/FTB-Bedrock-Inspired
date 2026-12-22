import { JOURNAL_FLOW } from "../export/journal";
import type { Edge } from "../schema/quest";
import { edgePolyline } from "./edgeGeometry";
import type { Point } from "./geometry";

export const JOURNAL_NODE_SIZE = 28;
export const JOURNAL_HIT_PADDING = 2;
export const JOURNAL_MAX_WIDTH = JOURNAL_FLOW.inner.width;
export const JOURNAL_HEADER = 20;
export const JOURNAL_NODE_MIN_Y = 22;
export const JOURNAL_COLUMN_STEP = 48;
export const JOURNAL_ROW_STEP = 32;

export function journalPageOverflow(page: { width: number; height: number }) {
  return page.width > JOURNAL_MAX_WIDTH;
}

export function clampJournalPage(width: number, height: number) {
  return {
    width: Math.min(JOURNAL_MAX_WIDTH, Math.max(1, Math.round(width))),
    height: Math.max(1, Math.round(height)),
  };
}

type SizedPoint = Point & { frameSize?: number };
type JournalNode = SizedPoint & { id: string };

export function journalMetrics(frame = JOURNAL_NODE_SIZE) {
  // Below the default frame the icon stays as large as it fits; above it, it grows with the frame.
  // Growing sizes keep the frame's parity, so the icon stays centred on whole units.
  const icon = frame > JOURNAL_NODE_SIZE
    ? frame - 2 * Math.round((frame - 16 * frame / JOURNAL_NODE_SIZE) / 2)
    : Math.round(16 * Math.min(1, frame / 24));
  return { frame, hit: frame + 2 * JOURNAL_HIT_PADDING, icon, inset: Math.round((frame - icon) / 2) };
}

/** Auto journal edges the author has not given a route or waypoints. */
export function journalAutoPath(from: JournalNode, to: JournalNode, siblings: readonly JournalNode[]): Point[] | undefined {
  if (to.x <= from.x) return undefined;
  const start = { x: Math.round(from.x + (from.frameSize ?? JOURNAL_NODE_SIZE) / 2), y: from.y };
  const end = { x: Math.round(to.x - (to.frameSize ?? JOURNAL_NODE_SIZE) / 2), y: to.y };
  if (from.y === to.y) return start.x < end.x ? [start, end] : [];
  const column = siblings.filter(node => node.x > from.x);
  const left = Math.min(...(column.length ? column : [to]).map(node => node.x - (node.frameSize ?? JOURNAL_NODE_SIZE) / 2));
  const mid = Math.round((start.x + left) / 2);
  if (mid <= start.x || mid >= end.x) return undefined;
  return [start, { x: mid, y: from.y }, { x: mid, y: to.y }, end];
}

/** One router per page (or drag preview). Only visible siblings share a trunk. */
export function journalPathRouter(quests: readonly JournalNode[]) {
  const nodes = quests.map(q => ({ ...q, frameSize: q.frameSize ?? JOURNAL_NODE_SIZE, shape: "square" }));
  const byId = new Map(nodes.map(q => [q.id, q]));
  return (edge: Edge, routes: readonly Edge[]): Point[] => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) return [];
    if (!edge.waypoints?.length && (!edge.route || edge.route === "tree")) {
      const auto = journalAutoPath(from, to, routes.flatMap(sibling => {
        const node = sibling.from === edge.from && byId.get(sibling.to);
        return node ? [node] : [];
      }));
      if (auto) return auto;
    }
    return journalRoute(edgePolyline(nodes, edge, "journal", routes, undefined, 1), from, to);
  };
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

/** Keep the route bends, square the path off, and stop at each node’s own frame. */
export function journalRoute(points: readonly Point[], from: SizedPoint, to: SizedPoint): Point[] {
  if (points.length < 2) return [];
  const path = orthogonalPath([{ x: from.x, y: from.y }, ...points.slice(1, -1), { x: to.x, y: to.y }]);
  if (path.length < 2) return [];
  path[0] = boundary(from, path[1], (from.frameSize ?? JOURNAL_NODE_SIZE) / 2);
  path[path.length - 1] = boundary(to, path[path.length - 2], (to.frameSize ?? JOURNAL_NODE_SIZE) / 2);
  return orthogonalPath(path);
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
