import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("id.syntax", () => {
  it("accepts the sample ids", () => {
    expect(errorCodes(minimal())).not.toContain("id.syntax");
  });
  it("flags a title key outside the campaign prefix", () => {
    const config = minimal();
    config.campaigns[0].quests[0].titleKey = "quest.ready";
    expect(errorCodes(config)).toContain("id.syntax");
  });
});
