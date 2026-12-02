import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("dep.self", () => {
  it("accepts a quest that does not depend on itself", () => {
    expect(errorCodes(minimal())).not.toContain("dep.self");
  });
  it("flags a self dependency", () => {
    const config = minimal();
    config.campaigns[0].quests[0].deps = ["ready"];
    expect(errorCodes(config)).toContain("dep.self");
  });
});
