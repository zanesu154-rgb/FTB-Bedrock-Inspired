import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("dep.missing", () => {
  it("accepts an empty dependency list", () => {
    expect(errorCodes(minimal())).not.toContain("dep.missing");
  });
  it("flags a missing dependency", () => {
    const config = minimal();
    config.campaigns[0].quests[0].deps = ["ghost"];
    expect(errorCodes(config)).toContain("dep.missing");
  });
});
