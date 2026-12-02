import { describe, expect, it } from "vitest";
import { ACTIVE, CLAIMABLE, COMPLETE, dependencyState, LOCKED } from "../../src/export/contract";

describe("dependencyState", () => {
  it("treats claimable as finished and locked as blocking", () => {
    expect(dependencyState(COMPLETE, CLAIMABLE)).toBe(COMPLETE);
    expect(dependencyState(CLAIMABLE, ACTIVE)).toBe(ACTIVE);
    expect(dependencyState(LOCKED, COMPLETE)).toBe(LOCKED);
    expect(dependencyState(ACTIVE, ACTIVE)).toBe(ACTIVE);
  });
});
