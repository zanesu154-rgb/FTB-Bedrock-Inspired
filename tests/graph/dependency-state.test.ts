import { describe, expect, it } from "vitest";
import { ACTIVE, CLAIMABLE, COMPLETE, dependencyState, LOCKED, QUEST_STATES, stateFor } from "../../src/export/contract";
import { thresholdMet } from "../../src/schema/dependencies";
import { loadRuntime } from "../runtime/chest-harness";

describe("dependencyState", () => {
  it("matches runtime graph.js across all 16 state combinations", () => {
    const runtime = loadRuntime<{ dependencyState: (from: string, to: string) => string }>("ui/graph.js", ["dependencyState"], {});
    const done = (state: string) => state === COMPLETE || state === CLAIMABLE;
    for (const from of QUEST_STATES) {
      for (const to of QUEST_STATES) {
        const expected = done(from) && done(to) ? COMPLETE : done(from) ? ACTIVE : LOCKED;
        expect(dependencyState(from, to)).toBe(expected);
        expect(runtime.dependencyState(from, to)).toBe(expected);
      }
    }
  });

  it("lights only the satisfied prerequisite edge when a count=2 target is still locked", () => {
    const completed = new Set<string>(["first"]);
    const unlocked = thresholdMet(["first", "second"], "count", 2, id => completed.has(id));
    expect(unlocked).toBe(false);
    const first = stateFor(true, false, true);
    const second = stateFor(false, false, true);
    const target = stateFor(false, false, unlocked);
    expect(target).toBe(LOCKED);
    expect(dependencyState(first, target)).toBe(ACTIVE);
    expect(dependencyState(second, target)).toBe(LOCKED);

    completed.add("second");
    const targetDone = stateFor(true, false, thresholdMet(["first", "second"], "count", 2, id => completed.has(id)));
    expect(dependencyState(first, targetDone)).toBe(COMPLETE);
    expect(dependencyState(COMPLETE, targetDone)).toBe(COMPLETE);
  });
});
