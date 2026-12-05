import { expect, it } from "vitest";
import { simulatedNodeVisual } from "../../src/editor/preview";
import { dependencyState } from "../../src/export/contract";

it("prefers an individual status for the badge and for the connected edge", () => {
  const from = simulatedNodeVisual("locked", [], "claimable");
  const to = simulatedNodeVisual("locked", ["first"], "active");
  expect(from).toBe("claimable");
  expect(dependencyState(from, to)).not.toBe(dependencyState("locked", "locked"));
  expect(simulatedNodeVisual("locked", [])).toBe("locked");
});
