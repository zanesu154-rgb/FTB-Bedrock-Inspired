import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("condition.empty", () => {
  it("accepts a checkmark", () => {
    expect(errorCodes(minimal())).not.toContain("condition.empty");
  });
  it("flags a quest with no conditions", () => {
    const config = minimal();
    config.campaigns[0].quests[0].conditions = [];
    expect(errorCodes(config)).toContain("condition.empty");
  });
});
