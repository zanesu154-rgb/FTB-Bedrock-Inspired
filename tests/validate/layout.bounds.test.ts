import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("layout.bounds", () => {
  it("accepts a node inside the page", () => {
    expect(errorCodes(minimal())).not.toContain("layout.bounds");
  });
  it("rejects a node whose center fits but whose box intersects the canvas border", () => {
    const config = minimal();
    config.campaigns[0].quests[0].x = 16;
    expect(errorCodes(config)).not.toContain("layout.bounds");
    expect(errorCodes(config)).toContain("layout.margin");
    config.campaigns[0].quests[0].x = 17;
    expect(errorCodes(config)).not.toContain("layout.margin");
    Object.assign(config.campaigns[0].quests[0], { x: 203, y: 203 });
    expect(errorCodes(config)).not.toContain("layout.margin");
    config.campaigns[0].quests[0].y = 204;
    expect(errorCodes(config)).toContain("layout.margin");
  });
});
