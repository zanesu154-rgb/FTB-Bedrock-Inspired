import { describe, expect, it } from "vitest";
import { forbidden } from "../../src/export/selfCheck";

describe("self check", () => {
  it("does not treat minecraft: as raft:", () => {
    expect(forbidden("minecraft:oak_planks")).toEqual([]);
    expect(forbidden("raft:quest_book")).toContain("raft:");
  });
});
