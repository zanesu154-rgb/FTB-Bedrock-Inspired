import { expect, it } from "vitest";
import { linesOverlap, raisedStates } from "../../src/editor/edgeGeometry";

const p = (x: number, y: number) => ({ x, y });
// One quest at the bottom; three above it, reached through the same trunk.
const left = { from: "a", points: [p(0, 100), p(0, 0)] };
const middle = { from: "a", points: [p(0, 100), p(0, 60), p(50, 60), p(50, 0)] };
const right = { from: "a", points: [p(0, 100), p(0, 60), p(100, 60), p(100, 0)] };

it("tells a shared stretch from a crossing, a touch and a parallel line", () => {
  expect(linesOverlap(middle.points, right.points, 8)).toBe(true);
  expect(linesOverlap(left.points, right.points, 8)).toBe(true);
  expect(linesOverlap([p(0, 0), p(100, 0)], [p(50, -50), p(50, 50)], 8)).toBe(false);
  expect(linesOverlap([p(0, 0), p(50, 0)], [p(50, 0), p(100, 0)], 8)).toBe(false);
  expect(linesOverlap([p(0, 0), p(100, 0)], [p(0, 9), p(100, 9)], 8)).toBe(false);
  expect(linesOverlap([p(0, 0), p(100, 0)], [p(80, 0), p(20, 0)], 8)).toBe(true);
});

it("raises only lines that share a stretch, and active only between different quests", () => {
  const alone = { from: "a", points: [p(0, 100), p(-80, 100)] };
  expect(raisedStates([left, middle, right, alone], 8)).toEqual([["complete"], ["complete"], ["complete"], []]);
  const other = { from: "b", points: [p(200, 60), p(50, 60), p(50, 0)] };
  expect(raisedStates([middle, other], 8)).toEqual([["active", "complete"], ["active", "complete"]]);
});
