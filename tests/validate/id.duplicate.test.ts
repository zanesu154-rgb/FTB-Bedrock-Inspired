import { describe, expect, it } from "vitest";
import { errorCodes, minimal, node } from "../helpers";

describe("id.duplicate", () => {
  it("accepts unique ids", () => {
    expect(errorCodes(minimal())).not.toContain("id.duplicate");
  });
  it("flags a repeated quest id in one campaign", () => {
    const config = minimal();
    config.campaigns[0].quests.push(node("ready", { x: 100, y: 100 }));
    expect(errorCodes(config)).toContain("id.duplicate");
  });
});
