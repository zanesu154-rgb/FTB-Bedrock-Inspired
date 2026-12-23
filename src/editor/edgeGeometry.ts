import { STROKE } from "../export/raster";
import { visualFrameShape, type SkinId } from "../skin/frames";
import type { Edge } from "../schema/quest";
import { frameSize, type Point } from "./geometry";

type RouteEdge = Pick<Edge, "from" | "to" | "route"> & { waypoints?: readonly Point[] };

type Node = Point & { id: string; shape?: string; frameSize?: number };

export function edgePolyline(
  quests: readonly Node[],
  edge: RouteEdge,
  skin: SkinId = "prototype",
  siblings: readonly RouteEdge[] = [],
  waypointIndices?: number[],
  stroke = STROKE,
): Point[] {
  const from = quests.find((quest) => quest.id === edge.from);
  const to = quests.find((quest) => quest.id === edge.to);
  if (!from || !to) return [];
  const route = edge.route ?? (edge.waypoints?.length ? "manual" : "tree");
  const bends = route === "tree" ? fork(from, to, quests, siblings, stroke) : routeBends(from, to, route, edge.waypoints);
  const path = [from, ...bends, to];
  const start = exitFrame(from, path, skin, stroke);
  const end = exitFrame(to, [...path].reverse(), skin, stroke);
  if (!start || !end) return [];

  const lastSegment = path.length - 2 - end.segment;
  if (start.segment + start.exit >= lastSegment + (1 - end.exit)) return [];
  const visible = [start.point, ...path.slice(start.segment + 1, lastSegment + 1), end.point]
    .map(({ x, y }) => ({ x, y }));
  return visible.filter((point, index) => {
    const previous = visible[index - 1];
    if (previous?.x === point.x && previous.y === point.y) return false;
    if (index > 0) waypointIndices?.push(Math.min(start.segment + index - 1, lastSegment));
    return true;
  });
}

export function nearestSegment(points: readonly Point[], point: Point): number {
  let nearest = 0;
  let minimum = Infinity;
  for (let index = 0; index < points.length - 1; index++) {
    const from = points[index];
    const to = points[index + 1];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    const fraction = lengthSquared ? Math.max(0, Math.min(1,
      ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared)) : 0;
    const distance = (point.x - from.x - fraction * dx) ** 2 + (point.y - from.y - fraction * dy) ** 2;
    if (distance < minimum) {
      minimum = distance;
      nearest = index;
    }
  }
  return nearest;
}

function fork(from: Node, to: Node, quests: readonly Node[], edges: readonly RouteEdge[], stroke: number): Point[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
  const direction = Math.sign(to[axis] - from[axis]);
  const leaves = edges.flatMap(edge => {
    if (edge.from !== from.id || (edge.route ? edge.route !== "tree" : edge.waypoints?.length)) return [];
    const leaf = quests.find(node => node.id === edge.to);
    return leaf && direction * (leaf[axis] - from[axis]) > 0 &&
      (axis === "x" ? Math.abs(leaf.x - from.x) >= Math.abs(leaf.y - from.y) :
        Math.abs(leaf.y - from.y) > Math.abs(leaf.x - from.x)) ? [leaf] : [];
  });
  const total = edges.filter(edge => edge.from === from.id &&
    (edge.route ? edge.route === "tree" : !edge.waypoints?.length)).length;
  if (total >= 3) {
    const cross = axis === "x" ? "y" : "x";
    const ordered = [...leaves].sort((a, b) => direction * (a[axis] - b[axis]) || a[cross] - b[cross] || a.id.localeCompare(b.id));
    const used: number[] = [];
    const gap = stroke + 1;
    for (const leaf of ordered) {
      let tap = leaf[axis];
      const aligned = leaf[cross] === from[cross];
      if (aligned) tap -= direction * (frameSize(leaf) / 2 + gap);
      while (used.some(position => Math.abs(position - tap) < gap)) tap -= direction * gap;
      used.push(tap);
      if (leaf.id !== to.id) continue;
      if (aligned || direction * (tap - from[axis]) <= frameSize(from) / 2) return routeBends(from, to, "orthogonal").slice();
      const turn = { ...from, [axis]: tap };
      return tap === to[axis] ? [turn] : [turn, { ...to, [axis]: tap }];
    }
  }
  if (leaves.length < 2) return [];
  const clear = Math.min(...leaves.map(leaf => direction * (leaf[axis] - from[axis]) - frameSize(leaf) / 2));
  const half = frameSize(from) / 2;
  if (clear <= half + 8) return [];
  // Give sibling edges one shared trunk. Keep branches clear of the nearest node.
  const length = Math.round(half + (clear - half) * 0.45);
  return [{ ...from, [axis]: from[axis] + length * direction }];
}

export function routeBends(from: Point, to: Point, route: NonNullable<Edge["route"]>, waypoints: readonly Point[] = []): readonly Point[] {
  if (route === "manual") return waypoints;
  if (route === "tree") return [];
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (!dx || !dy) return [];
  if (route === "orthogonal") return [{ x: to.x, y: from.y }];
  if (Math.abs(dx) === Math.abs(dy)) return [];
  const excess = Math.abs(Math.abs(dx) - Math.abs(dy));
  if (route === "angled") {
    return Math.abs(dx) > Math.abs(dy)
      ? [{ x: from.x + Math.round(dx / 3), y: from.y }]
      : [{ x: from.x, y: from.y + Math.round(dy / 3) }];
  }
  return Math.abs(dx) > Math.abs(dy)
    ? [{ x: from.x + Math.sign(dx) * excess, y: from.y }]
    : [{ x: from.x, y: from.y + Math.sign(dy) * excess }];
}

function exitFrame(node: Node, path: readonly Point[], skin: SkinId, stroke: number) {
  const shape = visualFrameShape(skin, node.shape ?? "normal");
  const half = frameSize(node) / 2;
  const inside = ({ x, y }: Point) => {
    const dx = Math.abs(x - node.x);
    const dy = Math.abs(y - node.y);
    return (shape === "diamond" ? dx + dy : shape === "square" ? Math.max(dx, dy) : Math.hypot(dx, dy)) <= half;
  };
  for (let segment = 0; segment < path.length - 1; segment++) {
    const from = path[segment];
    const to = path[segment + 1];
    const dx = to.x - from.x, dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (!length || inside(to)) continue;
    const pointAt = (fraction: number) => ({
      x: from.x + dx * fraction,
      y: from.y + dy * fraction,
    });
    let low = 0;
    let high = 1;
    for (let step = 0; step < 24; step++) {
      const mid = (low + high) / 2;
      if (inside(pointAt(mid))) low = mid;
      else high = mid;
    }
    const extended = Math.max(0, high - stroke / 2 / length);
    return { segment, exit: high, fraction: extended, point: pointAt(extended) };
  }
}

export function edgeLabelPoint(points: readonly Point[]): Point | undefined {
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  let middle = lengths.reduce((total, length) => total + length, 0) / 2;
  for (const [index, length] of lengths.entries()) {
    if (length && middle <= length) {
      const start = points[index];
      const end = points[index + 1];
      return { x: start.x + (end.x - start.x) * middle / length, y: start.y + (end.y - start.y) * middle / length };
    }
    middle -= length;
  }
  return points[0];
}

/** Whether two lines run on top of each other for more than a crossing. */
export function linesOverlap(a: readonly Point[], b: readonly Point[], stroke: number) {
  for (let i = 1; i < a.length; i++) {
    const [p, q] = [a[i - 1], a[i]];
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    if (!length) continue;
    const ux = (q.x - p.x) / length, uy = (q.y - p.y) / length;
    const along = (point: Point) => (point.x - p.x) * ux + (point.y - p.y) * uy;
    const beside = (point: Point) => Math.abs((point.x - p.x) * uy - (point.y - p.y) * ux);
    for (let j = 1; j < b.length; j++) {
      if (beside(b[j - 1]) >= stroke / 2 || beside(b[j]) >= stroke / 2) continue;
      const [from, to] = [along(b[j - 1]), along(b[j])].sort((x, y) => x - y);
      if (Math.min(length, to) - Math.max(0, from) > stroke) return true;
    }
  }
  return false;
}

/**
 * Lines that share a stretch, and the states in which each must be drawn over the others. Lines from one quest are
 * either all locked, or active and complete; lines from different quests can also mix locked and active.
 */
export function raisedStates(lines: readonly { from: string; points: readonly Point[] }[], stroke: number): ("active" | "complete")[][] {
  const raised = lines.map(() => new Set<"active" | "complete">());
  for (let i = 0; i < lines.length; i++) for (let j = 0; j < i; j++) {
    if (!linesOverlap(lines[i].points, lines[j].points, stroke)) continue;
    for (const index of [i, j]) {
      raised[index].add("complete");
      if (lines[i].from !== lines[j].from) raised[index].add("active");
    }
  }
  return raised.map(states => (["active", "complete"] as const).filter(state => states.has(state)));
}
