import { describe, expect, it } from "vitest";
import { errorCodes, minimal, warningCodes } from "../helpers";

describe("layout.bounds", () => {
  it("accepts a node inside the page", () => {
    expect(errorCodes(minimal())).not.toContain("layout.bounds");
  });
  it("warns when a node leaves the page and still accepts the integer", () => {
    const config = minimal();
    config.campaigns[0].quests[0].x = 0;
    expect(errorCodes(config)).not.toContain("layout.bounds");
    expect(warningCodes(config)).toContain("layout.bounds");
  });
});
