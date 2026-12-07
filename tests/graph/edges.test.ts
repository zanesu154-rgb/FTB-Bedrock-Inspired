import { describe, expect, it } from "vitest";
import { edgePolyline, routeBends } from "../../src/editor/edgeGeometry";
import { pageEdges } from "../../src/schema/edges";
import { loadSampleConfig } from "../../src/schema/sample";

describe("edge geometry", () => {
  it("follows a moved node and leaves the other line alone", () => {
    const config = loadSampleConfig();
    const quests = config.campaigns[0].quests;
    const [toSupplies, toHunter] = pageEdges(config, "trail", "start", "route");
    const beforeSupplies = edgePolyline(quests, { ...toSupplies, route: "orthogonal" });
    const beforeHunter = edgePolyline(quests, { ...toHunter, route: "orthogonal" });
    quests.find((quest) => quest.id === "supplies")!.x += 8;
    const afterSupplies = edgePolyline(quests, { ...toSupplies, route: "orthogonal" });
    const afterHunter = edgePolyline(quests, { ...toHunter, route: "orthogonal" });
    expect(afterSupplies[afterSupplies.length - 1]).not.toEqual(beforeSupplies[beforeSupplies.length - 1]);
    expect(afterHunter).toEqual(beforeHunter);
    expect(afterSupplies[0].x).toBeCloseTo(beforeSupplies[0].x, 4);
    expect(afterSupplies[0].y).toBeCloseTo(beforeSupplies[0].y, 4);
  });
});

describe("orthogonal edge routing", () => {
  const from = { id: "a", shape: "circle", x: 40, y: 70 } as const;
  const points = (x: number, y: number) => edgePolyline([from, { id: "b", shape: "circle", x, y }], { from: "a", to: "b", route: "orthogonal" }).map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }));

  it("connects aligned nodes directly, and uses a horizontal-first elbow when offset", () => {
    expect(points(100, 70)).toEqual([{ x: 53, y: 70 }, { x: 87, y: 70 }]);
    expect(points(90, 20)).toEqual([{ x: 53, y: 70 }, { x: 90, y: 70 }, { x: 90, y: 33 }]);
    expect(points(40, 20)).toEqual([{ x: 40, y: 57 }, { x: 40, y: 33 }]);
    expect(points(100, 20)).toEqual([{ x: 53, y: 70 }, { x: 100, y: 70 }, { x: 100, y: 33 }]);
  });

  it("drops a bend inside a node and omits a segment between overlapping frames", () => {
    expect(points(48, 20)).toEqual([{ x: 48, y: 59 }, { x: 48, y: 33 }]);
    expect(points(58, 70)).toEqual([]);
  });
});

it("routes axis-first 45° and free-angle paths and retains manual points", () => {
  const start = { x: 20, y: 20 }, end = { x: 120, y: 60 };
  expect(routeBends(start, end, "diagonal")).toEqual([{ x: 80, y: 20 }]);
  expect(routeBends(start, end, "angled")).toEqual([{ x: 53, y: 20 }]);
  expect(routeBends(end, start, "diagonal")).toEqual([{ x: 60, y: 60 }]);
  expect(routeBends(start, end, "manual", [{ x: 35, y: 40 }])).toEqual([{ x: 35, y: 40 }]);
});

it("shares a trunk before fanning out to each node rim", () => {
  const nodes = [
    { id: "root", x: 36, y: 60, shape: "circle" },
    { id: "a", x: 112, y: 40, shape: "circle" },
    { id: "b", x: 112, y: 91, shape: "circle" },
  ] as const;
  const edges = [{ from: "root", to: "a" }, { from: "root", to: "b" }];
  const [a, b] = edges.map(edge => edgePolyline(nodes, edge, "adrift", edges));
  expect(a.slice(0, 2)).toEqual(b.slice(0, 2));
  expect(a).toHaveLength(3);
  expect(b).toHaveLength(3);
  expect(a[2].y).toBeLessThan(a[1].y);
  expect(b[2].y).toBeGreaterThan(b[1].y);
  for (const [path, node] of [[a, nodes[1]], [b, nodes[2]]] as const) {
    const end = path.at(-1)!;
    expect(Math.abs(Math.hypot(end.x - node.x, end.y - node.y) - 13)).toBeLessThan(1);
  }
});

it.each(["circle", "square", "diamond"])("extends centerline inward by stroke/2 without gaps or protrusion on %s frames", shape => {
  const metric = (x: number, y: number) => shape === "square" ? Math.max(x, y) : shape === "diamond" ? x + y : Math.hypot(x, y);
  for (const degrees of [0, 90, 45, 30]) {
    const angle = degrees * Math.PI / 180;
    const a = { id: "a", shape, x: 0, y: 0, frameSize: 34 };
    const b = { ...a, id: "b", x: 100 * Math.cos(angle), y: 100 * Math.sin(angle) };
    const [start, end] = edgePolyline([a, b], { from: "a", to: "b", route: "manual" });
    for (const [node, point] of [[a, start], [b, end]] as const) {
      // Centerline end is strictly inside the node boundary (no gap)
      expect(metric(Math.abs(point.x - node.x), Math.abs(point.y - node.y))).toBeLessThan(17);
      // Both corners of the 8-unit line cap stay inside the node boundary (no protrusion)
      for (const sign of [-1, 1]) {
        const x = Math.abs(point.x - node.x - sign * 4 * Math.sin(angle));
        const y = Math.abs(point.y - node.y + sign * 4 * Math.cos(angle));
        expect(metric(x, y)).toBeLessThanOrEqual(17 + 1e-5);
      }
    }
  }
});

it("takes six distinct right-angle branches from a common trunk", () => {
  const root = { id: "root", x: 20, y: 140 };
  const children = Array.from({ length: 6 }, (_, index) => ({ id: `child_${index}`, x: 120 + index * 42, y: 60 }));
  const edges = children.map(({ id }) => ({ from: root.id, to: id }));
  const runs = edges.map(edge => edgePolyline([root, ...children], edge, "prototype", edges, undefined, 6));
  expect(runs.map(points => points.length)).toEqual(Array(6).fill(3));
  for (const [start, bend, end] of runs) {
    expect(start.y).toBe(bend.y);
    expect(bend.x).toBe(end.x);
  }
  expect(new Set(runs.map(([, bend]) => bend.x)).size).toBe(6);
});
