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
): Point[] {
  const from = quests.find((quest) => quest.id === edge.from);
  const to = quests.find((quest) => quest.id === edge.to);
  if (!from || !to) return [];
  const route = edge.route ?? (edge.waypoints?.length ? "manual" : "tree");
  const bends = route === "tree" ? fork(from, to, quests, siblings) : routeBends(from, to, route, edge.waypoints);
  const path = [from, ...bends, to];
  const start = exitFrame(from, path, skin);
  const end = exitFrame(to, [...path].reverse(), skin);
  if (!start || !end) return [];

  const lastSegment = path.length - 2 - end.segment;
  if (start.segment + start.fraction >= lastSegment + (1 - end.fraction)) return [];
  return [start.point, ...path.slice(start.segment + 1, lastSegment + 1), end.point]
    .map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }))
    .filter((point, index, points) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
}

function fork(from: Node, to: Node, quests: readonly Node[], edges: readonly RouteEdge[]): Point[] {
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

function exitFrame(node: Node, path: readonly Point[], skin: SkinId) {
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
    if (inside(to)) continue;
    const pointAt = (fraction: number) => ({
      x: from.x + (to.x - from.x) * fraction,
      y: from.y + (to.y - from.y) * fraction,
    });
    let low = 0;
    let high = 1;
    for (let step = 0; step < 24; step++) {
      const mid = (low + high) / 2;
      if (inside(pointAt(mid))) low = mid;
      else high = mid;
    }
    return { segment, fraction: low, point: pointAt(low) };
  }
}
