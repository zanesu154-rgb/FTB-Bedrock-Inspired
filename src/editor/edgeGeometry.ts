import { visualFrameShape, type SkinId } from "../skin/frames";
import type { Shape } from "../schema/quest";
import { NODE_HALF, type Point } from "./geometry";

type Node = Point & { id: string; shape?: Shape };

export function edgePolyline(
  quests: readonly Node[],
  edge: { from: string; to: string; waypoints?: readonly Point[] },
  skin: SkinId = "prototype",
): Point[] {
  const from = quests.find((quest) => quest.id === edge.from);
  const to = quests.find((quest) => quest.id === edge.to);
  if (!from || !to) return [];
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const bend = dx && dy && dx !== dy ? [{ x: to.x, y: from.y }] : [];
  const path = [from, ...(edge.waypoints?.length ? edge.waypoints : bend), to];
  const start = exitFrame(from, path, skin);
  const end = exitFrame(to, [...path].reverse(), skin);
  if (!start || !end) return [];

  const lastSegment = path.length - 2 - end.segment;
  if (start.segment + start.fraction >= lastSegment + (1 - end.fraction)) return [];
  return [start.point, ...path.slice(start.segment + 1, lastSegment + 1), end.point]
    .map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }))
    .filter((point, index, points) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
}

function exitFrame(node: Node, path: readonly Point[], skin: SkinId) {
  const shape = visualFrameShape(skin, node.shape ?? "normal");
  const prototype = shape === "normal" || shape === "milestone";
  // The legacy sprites have transparent padding. Their foreground occupies 20 px.
  const half = prototype ? 10 : NODE_HALF;
  const rectangular = prototype || shape === "square";
  const inside = ({ x, y }: Point) => {
    const dx = Math.abs(x - node.x);
    const dy = Math.abs(y - node.y);
    return (rectangular ? Math.max(dx, dy) : Math.hypot(dx, dy)) <= half;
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
