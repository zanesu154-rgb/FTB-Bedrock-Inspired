import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("layout.bounds", () => {
  it("accepts a node inside the page", () => {
    expect(errorCodes(minimal())).not.toContain("layout.bounds");
  });
  it("flags a node whose box leaves the page", () => {
    const config = minimal();
    config.campaigns[0].quests[0].x = 0;
    expect(errorCodes(config)).toContain("layout.bounds");
  });
});
