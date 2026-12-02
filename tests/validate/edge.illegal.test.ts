import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("edge.illegal", () => {
  it("accepts derived edges", () => {
    const config = minimal();
    delete config.campaigns[0].chapters[0].pages[0].edges;
    expect(errorCodes(config)).not.toContain("edge.illegal");
  });
  it("flags a self edge", () => {
    const config = minimal();
    config.campaigns[0].chapters[0].pages[0].edges = [{ from: "ready", to: "ready" }];
    expect(errorCodes(config)).toContain("edge.illegal");
  });
});
